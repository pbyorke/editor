// Ilo reads the idea box, and ticks an idea off when Pete says so.
//   node scripts/ideas.js list
//   node scripts/ideas.js done <id>
// --practice uses the running emulators. The key is made on the Idea box page.
import { readFileSync, writeFileSync, chmodSync } from 'node:fs';
import { createReader, LIVE, PRACTICE } from './idea-reader.js';
import { groupIdeas, looksLikeKey } from '../js/lib/ideas.js';

const practice = process.argv.includes('--practice');
const [command, id] = process.argv.slice(2).filter(a => a !== '--practice');
const folder = `${process.env.HOME}/code-tools/editor`;
const keyFile = `${folder}/idea-key${practice ? '-practice' : ''}.txt`;
const sessionFile = `${folder}/idea-session${practice ? '-practice' : ''}.json`;

const read = file => { try { return readFileSync(file, 'utf8'); } catch { return null; } };

async function main() {
  if (command !== 'list' && !(command === 'done' && id)) throw new Error('Use: node scripts/ideas.js list, or done <id>');
  const code = read(keyFile)?.trim();
  if (!code) throw new Error('No key yet. Make one on the Idea box page.');
  if (!looksLikeKey(code)) throw new Error('The key file does not hold a key. Copy the key again and save it.');
  const reader = createReader({ ...(practice ? PRACTICE : LIVE), code, session: JSON.parse(read(sessionFile) ?? 'null'), fetch });
  try {
    if (command === 'done') {
      await reader.done(id);
      console.log(`Ticked ${id}.`);
    } else {
      const [headings, ideas] = await Promise.all([reader.headings(), reader.ideas()]);
      const groups = groupIdeas(headings, ideas, { showDone: false });
      for (const group of groups) {
        console.log(`## ${group.label}`);
        for (const idea of group.ideas) console.log(`- [ ] ${idea.id}  ${idea.text.replace(/\n/g, '\n      ')}`);
        console.log('');
      }
      if (!groups.length) console.log('No open ideas.');
    }
  } finally {
    if (reader.session()) {
      writeFileSync(sessionFile, JSON.stringify(reader.session()), { mode: 0o600 });
      chmodSync(sessionFile, 0o600);
    }
  }
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
