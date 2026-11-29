// The book's history: a private GitHub repository, one file per chapter.
export const pathFor = (bookId, number) => `${bookId}/chapter-${String(number).padStart(2, '0')}.md`;

// btoa alone breaks on anything beyond Latin-1, so go through UTF-8 bytes.
function toBase64(text) {
  let binary = '';
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte);
  return btoa(binary);
}
const fromBase64 = data =>
  new TextDecoder('utf-8', { ignoreBOM: true }).decode(Uint8Array.from(atob(data.replace(/\s/g, '')), c => c.charCodeAt(0)));

export function createHistory({ token, owner = 'pbyorke', repo = 'editor-books', fetchImpl = (...a) => fetch(...a) }) {
  const base = `https://api.github.com/repos/${owner}/${repo}`;

  async function call(url, options = {}) {
    if (!token) throw new Error('Enter your GitHub key first.');
    const headers = {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
    };
    try {
      return await fetchImpl(url, { ...options, headers, cache: 'no-store' });
    } catch {
      throw new Error('Could not reach GitHub. Check your connection and try again.');
    }
  }

  const failure = status => new Error(
    status === 401 ? 'GitHub did not accept the key.'
      : status === 403 ? `GitHub refused. The key needs read and write access to ${repo} contents.`
        : `GitHub did not save (error ${status}). Try again.`,
  );

  async function check() {
    const response = await call(base);
    if (response.status === 404) throw new Error(`The key cannot see ${repo}.`);
    if (!response.ok) throw failure(response.status);
    if ((await response.json()).private !== true) throw new Error(`${repo} is not private. Nothing was saved.`);
  }

  async function save(path, content, message) {
    await check();
    const url = `${base}/contents/${path}`;
    for (let attempt = 1; ; attempt++) {
      const found = await call(url);
      if (!found.ok && found.status !== 404) throw failure(found.status);
      const file = found.ok ? await found.json() : null;
      if (file && fromBase64(file.content) === content) return { committed: false };
      const put = await call(url, { method: 'PUT', body: JSON.stringify({ message, content: toBase64(content), sha: file?.sha }) });
      if (put.ok) return { committed: true };
      if (attempt > 1 || (put.status !== 409 && put.status !== 422)) throw failure(put.status);
    }
  }

  return { check, save };
}
