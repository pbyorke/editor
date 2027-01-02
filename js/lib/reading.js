// Keeps a highlight in the chapter alive, so that words can be copied from it.

/** True when some of the element's text is highlighted. */
export function hasSelectionIn(selection, el) {
  return Boolean(selection && !selection.isCollapsed && (el.contains(selection.anchorNode) || el.contains(selection.focusNode)));
}

/** Everything that shows in the chapter text. Drawing it again only when this changes leaves a highlight alone. */
export function textKey({ text, threads, pending, active, found, drawing }) {
  return JSON.stringify([text, threads.map(t => [t.position, t.number]), pending, active, found && [found.start, found.end], drawing]);
}
