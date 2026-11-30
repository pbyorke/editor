// The sums behind the scroll bar beside the text.
// view and page are the heights of the window and the whole page; track is the bar's.

const SMALLEST = 44; // a handle a finger can still catch
const within = (value, most) => Math.min(Math.max(value, 0), most);

/** The handle's height and distance down the bar, or null if the page does not scroll. */
export function thumbFor({ scroll, view, page, track }) {
  if (page - view <= 1) return null;
  const height = Math.min(Math.max((view / page) * track, SMALLEST), track);
  return { height, top: within(scroll / (page - view), 1) * (track - height) };
}

/** Where to scroll the page when the handle, of the given height, is dragged to top. */
export function scrollAt({ top, height, view, page, track }) {
  if (track <= height) return 0;
  return within(top / (track - height), 1) * Math.max(page - view, 0);
}
