// Puts a mark into the comment being typed, where the cursor is.

/**
 * The text with the mark in place of whatever is selected, and where the cursor goes after it.
 * Returns null when the result would be longer than the box allows.
 */
export function insertMark(value, start, end, mark, most) {
  const from = Math.min(Math.max(start ?? value.length, 0), value.length);
  const to = Math.min(Math.max(end ?? from, from), value.length);
  const next = value.slice(0, from) + mark + value.slice(to);
  return next.length > most ? null : { value: next, cursor: from + mark.length };
}
