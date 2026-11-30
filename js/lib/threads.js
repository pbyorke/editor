// Groups comments with their replies and numbers them in text order.
const byTime = (a, b) => a.created - b.created || a.id.localeCompare(b.id);

export function buildThreads(comments) {
  const rootIds = new Set(comments.filter(c => c.parent === null).map(c => c.id));
  // A reply whose comment cannot be found stands on its own, so nothing is lost.
  const isRoot = c => c.parent === null || !rootIds.has(c.parent);
  return comments
    .filter(isRoot)
    .map(root => ({ position: root.position, root, replies: comments.filter(c => !isRoot(c) && c.parent === root.id && !c.deleted).sort(byTime) }))
    .filter(t => !t.root.deleted || t.replies.length)
    .sort((a, b) => a.position - b.position || byTime(a.root, b.root))
    .map((t, i) => ({ number: i + 1, ...t }));
}

/** The threads one editor has a hand in: their comment, or a reply of theirs. Numbers stay as they were. */
export function threadsBy(threads, editorId) {
  const own = c => c.editorId === editorId && !c.deleted;
  return threads.filter(t => own(t.root) || t.replies.some(own));
}

/** The thread in which a comment appears, itself or as a reply. */
export const threadWith = (threads, id) => threads.find(t => t.root.id === id || t.replies.some(r => r.id === id));
