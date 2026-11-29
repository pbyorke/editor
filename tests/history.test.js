import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHistory, pathFor } from '../js/lib/history.js';

// A stand-in for GitHub's REST API that keeps files in memory.
function fakeGitHub({ isPrivate = true, repoStatus = 200, conflicts = 0 } = {}) {
  const files = new Map(), calls = [];
  let version = 0;
  const reply = (status, body) => ({ ok: status < 300, status, json: async () => body });
  const fetchImpl = async (url, options = {}) => {
    const method = options.method ?? 'GET';
    calls.push({ url, method, options });
    const m = /\/repos\/pbyorke\/editor-books(?:\/contents\/(.+))?$/.exec(url);
    if (!m) return reply(404, {});
    if (!m[1]) return reply(repoStatus, { private: isPrivate });
    const path = m[1];
    if (method === 'GET') {
      const file = files.get(path);
      // GitHub breaks the base64 into lines.
      return file ? reply(200, { sha: file.sha, encoding: 'base64', content: file.content.replace(/(.{60})/g, '$1\n') }) : reply(404, {});
    }
    if (conflicts-- > 0) return reply(409, {});
    const body = JSON.parse(options.body);
    if (files.has(path) && files.get(path).sha !== body.sha) return reply(422, {});
    files.set(path, { sha: `s${++version}`, content: body.content, message: body.message });
    return reply(201, {});
  };
  return { files, calls, fetchImpl, puts: () => calls.filter(c => c.method === 'PUT') };
}
const make = gh => createHistory({ token: 'test-token', fetchImpl: gh.fetchImpl });
const text = '“q” é ⟦1⟧ 😀\r\n';
const decode = x => Buffer.from(x, 'base64').toString('utf8');

test('one file per chapter, named by number', () => {
  assert.equal(pathFor('my-book', 7), 'my-book/chapter-07.md');
});
test('a new file arrives byte for byte, with the message and headers', async () => {
  const gh = fakeGitHub();
  assert.deepEqual(await make(gh).save('b/chapter-01.md', text, 'round 1'), { committed: true });
  assert.equal(decode(gh.files.get('b/chapter-01.md').content), text);
  assert.equal(gh.files.get('b/chapter-01.md').message, 'round 1');
  const headers = gh.puts()[0].options.headers;
  assert.equal(headers.Authorization, 'Bearer test-token');
  assert.equal(headers['X-GitHub-Api-Version'], '2022-11-28');
});
test('saving the same text again commits nothing', async () => {
  const gh = fakeGitHub(), h = make(gh);
  await h.save('b/chapter-01.md', text, 'a');
  assert.deepEqual(await h.save('b/chapter-01.md', text, 'b'), { committed: false });
  assert.equal(gh.puts().length, 1);
});
test('changed text replaces the file', async () => {
  const gh = fakeGitHub(), h = make(gh);
  await h.save('b/chapter-01.md', 'one', 'a');
  await h.save('b/chapter-01.md', 'two', 'b');
  assert.equal(decode(gh.files.get('b/chapter-01.md').content), 'two');
});
test('a conflict is tried once more', async () => {
  const gh = fakeGitHub({ conflicts: 1 });
  assert.deepEqual(await make(gh).save('p.md', 'x', 'm'), { committed: true });
  assert.equal(gh.puts().length, 2);
});
test('a second conflict is reported', async () => {
  await assert.rejects(make(fakeGitHub({ conflicts: 5 })).save('p.md', 'x', 'm'), /did not save/);
});
test('a repository that is not private is never written to', async () => {
  const gh = fakeGitHub({ isPrivate: false });
  await assert.rejects(make(gh).save('p.md', 'x', 'm'), /not private/);
  assert.equal(gh.puts().length, 0);
});
test('a bad key and an unseen repository are explained', async () => {
  await assert.rejects(make(fakeGitHub({ repoStatus: 401 })).check(), /did not accept/);
  await assert.rejects(make(fakeGitHub({ repoStatus: 404 })).check(), /cannot see/);
});
test('a lost connection is explained', async () => {
  const h = createHistory({ token: 't', fetchImpl: async () => { throw new TypeError('fetch failed'); } });
  await assert.rejects(h.check(), /Could not reach GitHub/);
});
test('without a key nothing is sent', async () => {
  const gh = fakeGitHub();
  await assert.rejects(createHistory({ token: '', fetchImpl: gh.fetchImpl }).check(), /key/);
  assert.equal(gh.calls.length, 0);
});
