// Which words of a paragraph changed: those outside the longest run of words both share.
export function wordDiff(before, after) {
  const a = before.match(/\s+|\S+/g) ?? [], b = after.match(/\s+|\S+/g) ?? [];
  // long[i][j] is the length of the longest common sequence of a from i and b from j.
  const long = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) long[i][j] = a[i] === b[j] ? long[i + 1][j + 1] + 1 : Math.max(long[i + 1][j], long[i][j + 1]);
  }
  const out = { before: [], after: [] };
  const add = (runs, text, changed) => {
    const last = runs.at(-1);
    if (last?.changed === changed) last.text += text;
    else runs.push({ text, changed });
  };
  let i = 0, j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) { add(out.before, a[i++], false); add(out.after, b[j++], false); }
    else if (j >= b.length || (i < a.length && long[i + 1][j] >= long[i][j + 1])) add(out.before, a[i++], true);
    else add(out.after, b[j++], true);
  }
  return out;
}
