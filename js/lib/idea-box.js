// What the idea page does with the database, kept apart so that it can be tested.
import { findHeading } from './ideas.js';

/** 'done', 'failed' (nothing known to be saved), or 'stale' (saved, but the box could not be fetched again). */
export async function writeThenReload(write, reload, log = console.error, saved = () => {}) {
  let outcome = 'done';
  try {
    await write();
    saved();
  } catch (error) {
    log(error);
    outcome = 'failed';
  }
  try {
    await reload();
  } catch (error) {
    log(error);
    if (outcome === 'done') outcome = 'stale';
  }
  return outcome;
}

/** The same action, ignoring taps made while it is still working. */
export function oneAtATime(action) {
  let busy = false;
  return async (...args) => {
    if (busy) return;
    busy = true;
    try { return await action(...args); } finally { busy = false; }
  };
}

/** The ID of the heading with this name, added only if the database has none yet. */
export async function addName(store, series, book) {
  return findHeading(await store.listIdeaHeadings(), series, book)?.id ?? store.addIdeaHeading({ series, book });
}
