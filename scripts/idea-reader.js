// Ilo's way into the idea box: Firebase's web interface, signed in anonymously and
// joined with the key. The database rules allow reading the box and ticking, no more.
import { firebaseConfig } from '../js/firebase-config.js';

const live = project => `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents`;
export const LIVE = {
  urls: { auth: 'https://identitytoolkit.googleapis.com/v1', token: 'https://securetoken.googleapis.com/v1', documents: live(firebaseConfig.projectId) },
  apiKey: firebaseConfig.apiKey,
};
export const PRACTICE = {
  urls: {
    auth: 'http://localhost:9099/identitytoolkit.googleapis.com/v1', token: 'http://localhost:9099/securetoken.googleapis.com/v1',
    documents: 'http://localhost:8080/v1/projects/demo-editor/databases/(default)/documents',
  },
  apiKey: 'demo-key',
};

const NO_KEY = "Ilo's key no longer works. Make a new one on the Idea box page.";

const plain = value => {
  if ('stringValue' in value) return value.stringValue;
  if ('booleanValue' in value) return value.booleanValue;
  if ('timestampValue' in value) return new Date(value.timestampValue);
  return null;
};
const record = document => ({
  id: document.name.split('/').pop(),
  ...Object.fromEntries(Object.entries(document.fields ?? {}).map(([name, value]) => [name, plain(value)])),
});

/** session: what session() gave last time, so that one anonymous account is used again. */
export function createReader({ urls, apiKey, code, session: saved, fetch }) {
  let session = saved ?? null, token = null, joining = null;

  async function call(url, options = {}) {
    const response = await fetch(url, options);
    const body = await response.json().catch(() => ({}));
    if (response.ok) return body;
    throw Object.assign(new Error(body.error?.message ?? `Firebase answered ${response.status}.`), { status: response.status });
  }
  const post = (url, body) => call(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const store = (path, options = {}) => call(`${urls.documents}/${path}`, { ...options, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } });

  // Reads made at the same time share one sign-in.
  const signIn = () => (joining ??= join().catch(error => { joining = null; throw error; }));

  async function join() {
    if (session) {
      try {
        const fresh = await post(`${urls.token}/token?key=${apiKey}`, { grant_type: 'refresh_token', refresh_token: session.refreshToken });
        token = fresh.id_token;
        session = { uid: fresh.user_id, refreshToken: fresh.refresh_token };
      } catch (error) {
        if (error.status !== 400) throw error; // refused for good: sign in afresh
        session = null;
      }
    }
    if (!session) {
      const made = await post(`${urls.auth}/accounts:signUp?key=${apiKey}`, { returnSecureToken: true });
      token = made.idToken;
      session = { uid: made.localId, refreshToken: made.refreshToken };
    }
    try {
      await store(`ideaReaders/${session.uid}`, { method: 'PATCH', body: JSON.stringify({ fields: { code: { stringValue: code } } }) });
    } catch (error) {
      throw error.status === 403 ? new Error(NO_KEY) : error;
    }
  }

  async function list(collection) {
    await signIn();
    const found = [];
    let page = '';
    do {
      const body = await store(`${collection}?pageSize=300${page && `&pageToken=${encodeURIComponent(page)}`}`);
      found.push(...(body.documents ?? []).map(record));
      page = body.nextPageToken ?? '';
    } while (page);
    return found;
  }

  return {
    headings: () => list('ideaHeadings'),
    ideas: () => list('ideas'),
    async done(id) {
      await signIn();
      if (!/^[A-Za-z0-9]+$/.test(id)) throw new Error('No idea has that ID.');
      try {
        await store(`ideas/${id}?updateMask.fieldPaths=done&currentDocument.exists=true`, { method: 'PATCH', body: JSON.stringify({ fields: { done: { booleanValue: true } } }) });
      } catch (error) {
        // A tick on something that is not there is refused or not found, as the database sees fit.
        if (error.status === 404 || error.status === 403) throw new Error('No idea has that ID.');
        throw error;
      }
    },
    session: () => session,
  };
}
