import { test } from 'node:test';
import assert from 'node:assert/strict';
import { joinAsEditor } from '../js/lib/session.js';

const fail = code => Object.assign(new Error(code), { code });

// A device with a saved sign-in. refresh is the error a token refresh gives, if any.
function device({ saved = 'old', refresh = null, joins = {} } = {}) {
  const log = [];
  const user = uid => ({ uid, getIdToken: async () => { log.push('refresh'); if (refresh) throw fail(refresh); return 't'; } });
  const auth = { currentUser: saved ? user(saved) : null };
  return {
    log, auth,
    signInAnonymously: async () => { log.push('sign in'); auth.currentUser = user('new'); },
    signOut: async () => { log.push('sign out'); auth.currentUser = null; },
    join: async uid => { log.push(`join ${uid}`); if (joins[uid]) throw fail(joins[uid]); return { uid }; },
  };
}

test('a first visit signs in and joins', async () => {
  const d = device({ saved: null });
  assert.deepEqual(await joinAsEditor(d), { uid: 'new' });
  assert.deepEqual(d.log, ['sign in', 'join new']);
});
test('a working saved sign-in is simply used', async () => {
  const d = device();
  assert.deepEqual(await joinAsEditor(d), { uid: 'old' });
  assert.deepEqual(d.log, ['join old']);
});
test('a saved sign-in Firebase no longer knows is replaced', async () => {
  for (const code of ['auth/invalid-refresh-token', 'auth/user-token-expired', 'auth/user-not-found', 'auth/user-disabled']) {
    const d = device({ refresh: code, joins: { old: 'unavailable' } });
    assert.deepEqual(await joinAsEditor(d), { uid: 'new' }, code);
    assert.deepEqual(d.log, ['join old', 'refresh', 'sign out', 'sign in', 'join new']);
  }
});
test('being offline keeps the saved sign-in', async () => {
  const d = device({ refresh: 'auth/network-request-failed', joins: { old: 'unavailable' } });
  await assert.rejects(joinAsEditor(d), { code: 'unavailable' });
  assert.ok(!d.log.includes('sign out'));
});
test('a dead link is reported as such, without signing out', async () => {
  const d = device({ joins: { old: 'bad-link' } });
  await assert.rejects(joinAsEditor(d), { code: 'bad-link' });
  assert.deepEqual(d.log, ['join old']);
});
