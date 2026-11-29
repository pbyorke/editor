import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const walk = dir => !existsSync(dir) ? [] : readdirSync(dir, { withFileTypes: true })
  .flatMap(e => e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]);

test('page code never turns text into markup', () => {
  const files = [...walk(join(root, 'js')), ...readdirSync(root).filter(n => n.endsWith('.html')).map(n => join(root, n))]
    .filter(f => /\.(js|html)$/.test(f));
  assert.ok(files.length > 0, 'nothing was checked');
  for (const f of files) {
    assert.doesNotMatch(readFileSync(f, 'utf8'), /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(/, f);
  }
});
