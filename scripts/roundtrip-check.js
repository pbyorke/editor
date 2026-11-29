// Reads every .md file in a folder, adds a comment to every paragraph, removes
// them again and checks the text is exactly as before. Writes nothing.
//   node scripts/roundtrip-check.js <folder>
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { maskHidden, parseBlocks, snapPosition } from '../js/lib/text.js';
import { buildDownload, stripComments, hasReservedMarks } from '../js/lib/comment-file.js';
import { formatStamp } from '../js/lib/dates.js';

const folder = process.argv[2];
if (!folder) { console.error('Give a folder.'); process.exit(1); }
let failed = 0;
for (const name of readdirSync(folder).filter(n => n.endsWith('.md')).sort()) {
  const source = readFileSync(join(folder, name), 'utf8');
  if (hasReservedMarks(source)) { console.log(`SKIP ${name} (already holds comment marks)`); continue; }
  const masked = maskHidden(source);
  const comments = parseBlocks(masked)
    .map((b, i) => ({ id: `c${i}`, parent: null, position: snapPosition(masked, b.end), editorId: 'e', name: 'Check', body: 'one\n\ntwo', created: new Date(i), deleted: false }))
    .filter(c => c.position !== null);
  const out = buildDownload(source, comments, formatStamp);
  const ok = stripComments(out) === source && (comments.length === 0 || out !== source);
  if (!ok) failed++;
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name} (${comments.length} comments)`);
}
process.exit(failed ? 1 : 0);
