// Times are shown in the reader's own time zone, on a 24-hour clock.
const two = n => String(n).padStart(2, '0');

/** The closing instant for a chosen day: 23:59 in this browser's time zone. */
export function closingInstant(day) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) throw new Error('Choose a closing date.');
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const at = new Date(y, mo - 1, d, 23, 59, 0, 0);
  if (at.getFullYear() !== y || at.getMonth() !== mo - 1 || at.getDate() !== d) {
    throw new Error('That date does not exist.');
  }
  return at;
}

/** YYYY-MM-DD HH:MM */
export function formatStamp(d) {
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

const closingFormat = new Intl.DateTimeFormat('en-US', {
  weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export const formatClosing = d => closingFormat.format(d);

export const isOpen = (closesAt, now) => now < closesAt;
