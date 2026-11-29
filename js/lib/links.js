// An editor's link carries only a long random code. The name is looked up from it.
function randomText(bytes) {
  const raw = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...raw)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Secret: 16 random bytes, 22 characters. */
export const newCode = () => randomText(16);

/** Not secret: marks which editor wrote a comment. */
export const newEditorId = () => randomText(8);

export const linkFor = (base, code) => `${base}#k=${code}`;

export function codeFromHash(hash) {
  const m = /^#k=([A-Za-z0-9_-]{22})$/.exec(hash);
  return m ? m[1] : null;
}

/** One line, no comment marks, at most 60 characters; null if nothing is left. */
export function cleanName(raw) {
  const name = String(raw).replace(/[⟦⟧]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60).trim();
  return name || null;
}
