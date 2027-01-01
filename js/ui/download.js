// Hands files to the browser to save. Several files travel as one .zip.
import { makeZip } from '../lib/zip.js';
import { formatStamp } from '../lib/dates.js';
import { h } from './dom.js';

/** zip: true makes a .zip even of one file. */
export function download(files, kind, { zip = files.length > 1 } = {}) {
  if (!files.length) return;
  const blob = !zip
    ? new Blob([files[0].text], { type: 'text/markdown;charset=utf-8' })
    : new Blob([makeZip(files)], { type: 'application/zip' });
  saveFile(blob, !zip ? files[0].name : `${kind}-${formatStamp(new Date()).slice(0, 10)}.zip`);
}

export function saveFile(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = h('a', { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/** The text exactly as it is on disk, keeping any byte order mark. */
export async function readText(file) {
  return new TextDecoder('utf-8', { ignoreBOM: true }).decode(await file.arrayBuffer());
}
