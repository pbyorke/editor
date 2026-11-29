// The Book box on the manager page. Nothing is chosen until Pete chooses it,
// so chapters cannot slip into another book by default.
export const NEW_BOOK = '*new*';

/** What the box should show after the list of books is redrawn. */
export function nextChoice(current, typed, titles) {
  if (current === NEW_BOOK) return titles.includes(typed.trim()) ? typed.trim() : NEW_BOOK;
  return titles.includes(current) ? current : '';
}

export function chosenTitle(choice, typed) {
  if (!choice) throw new Error('Choose a book first, in the Book box.');
  if (choice !== NEW_BOOK) return choice;
  const title = typed.trim();
  if (!title) throw new Error('Type a book title.');
  return title;
}
