// Moving from chapter to chapter.

/** The chapters on each side of one, in the order given, and its place among them. */
export function neighbors(chapters, id) {
  const at = chapters.findIndex(c => c.id === id);
  if (at < 0) return { previous: null, next: null, place: '' };
  return { previous: chapters[at - 1] ?? null, next: chapters[at + 1] ?? null, place: `${at + 1} of ${chapters.length}` };
}

/** A chapter's number and name, for the bar that stays at the top. */
export function chapterLabel({ number, title }) {
  const numbered = /^\s*(chapter\b|\d+\s*[.:\u2013\u2014-])/i.test(title);
  return numbered || !number ? title : `Chapter ${number}: ${title}`;
}

/** A label cut after its "Chapter x:"; one with no number at the start stays whole. */
export function splitLabel(label) {
  const lead = /^\s*(chapter\s+[^:\s]+\s*:?|\d+\s*[.:\u2013\u2014-])(?=\s|$)/i.exec(label)?.[0] ?? label;
  return { lead, rest: label.slice(lead.length) };
}

const TYPING = ['INPUT', 'TEXTAREA', 'SELECT'];

/** -1, 1 or 0: which way a key press asks to go. */
export function arrowStep({ key, altKey, ctrlKey, metaKey, shiftKey, repeat, defaultPrevented, target }) {
  if (altKey || ctrlKey || metaKey || shiftKey || repeat || defaultPrevented || TYPING.includes(target?.tagName)) return 0;
  return key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? 1 : 0;
}
