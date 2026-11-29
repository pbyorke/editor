// What may happen to a chapter next. A round's comments must never be left behind.
import { isOpen } from './dates.js';

export function planPutOut(existing, commentCount, now) {
  if (!existing) return { ok: true, round: 1 };
  const next = { ok: true, round: existing.round + 1 };
  if (existing.withdrawn) return next;
  if (isOpen(existing.closesAt, now)) return { ok: false, reason: 'open' };
  if (commentCount > 0 && !existing.takenBack) return { ok: false, reason: 'not-taken-back' };
  return next;
}

export const canTakeBack = (chapter, now) => !chapter.withdrawn && !isOpen(chapter.closesAt, now);

export const canWithdraw = commentCount => commentCount === 0;
