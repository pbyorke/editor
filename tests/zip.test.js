import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeZip, uniqueNames } from '../js/lib/zip.js';

const files = [{ name: '01-one.md', text: 'é ⟦1⟧ “q” 😀\r\nsecond\n' }, { name: '02-two.md', text: '' }, { name: 'long.md', text: 'x'.repeat(100000) }];

test('another program reads back every file exactly', () => {
  const dir = mkdtempSync(join(tmpdir(), 'zip-'));
  const path = join(dir, 'a.zip');
  writeFileSync(path, makeZip(files, new Date(2026, 11, 3, 14, 10)));
  assert.match(execFileSync('unzip', ['-t', path], { encoding: 'utf8' }), /No errors/);
  for (const f of files) {
    assert.equal(execFileSync('unzip', ['-p', path, f.name], { encoding: 'utf8', maxBuffer: 1e7 }), f.text, f.name);
  }
  rmSync(dir, { recursive: true });
});
test('two files with one name are both kept', () => {
  assert.deepEqual(uniqueNames([{ name: 'a.md' }, { name: 'a.md' }, { name: 'b' }, { name: 'a.md' }]).map(f => f.name), ['a.md', 'a (2).md', 'b', 'a (3).md']);
});
