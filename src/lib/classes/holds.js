// Holds a class spot while someone is on Stripe's checkout page, so two people
// can't both pay for the last one. There's nothing to store: Stripe already
// lists every checkout. A hold lasts HOLD_MINUTES; after that, the next person
// who wants the spot gets it, and the older checkout is closed first so it can
// no longer be paid. If nobody else wants it, the first person can still finish.

import { expireCheckoutSession, listCheckoutSessions } from '../stripe.js';
import { isPreview } from './config.js';

export const HOLD_MINUTES = 10;

// When Stripe closes an unfinished checkout by itself. 30 minutes is the
// shortest Stripe allows; the extra minute covers clock differences.
export const CHECKOUT_MINUTES = 31;

// Remembers this browser's latest checkout, so going back and trying again
// isn't blocked by the person's own earlier hold.
export const CHECKOUT_COOKIE = 'nycb_checkout';
export const SESSION_ID = /^cs_(test|live)_[A-Za-z0-9]+$/;

const seriesOf = (session) => [session.metadata?.series, session.metadata?.bundle_with].filter(Boolean);

// Call right after creating `mine`. True if it may keep its spot; if not, the
// caller should close it. `classes` must be a fresh read from before this call.
// Checking after creating means the later of two people sees the earlier one's
// checkout. Overselling by one now and then is fine; turning people away isn't.
export async function spotIsHeld(env, { classes, seriesKeys, role, mine, previousId }) {
  // A day back, because checkouts made without an expiry stay open that long.
  const sessions = await listCheckoutSessions(env, mine.created - 25 * 3600);
  const age = (s) => (mine.created - s.created) / 60;
  const ahead = sessions.filter(
    (s) =>
      s.id !== mine.id &&
      s.created < mine.created && // the very same second: let both in rather than turn both away
      s.metadata?.role === role &&
      (s.metadata?.site === 'preview') === isPreview(env) &&
      // Open = at checkout now. Complete = paid, but counts here only until its
      // row is on the sheet (after that it's in spotsLeft).
      (s.status === 'open' ||
        (s.status === 'complete' && age(s) <= CHECKOUT_MINUTES + 1 && !classes.recordedPayments.has(String(s.payment_intent || s.id))))
  );
  const fits = (holds) =>
    seriesKeys.every((key) => {
      const series = classes.series.find((s) => s.key === key);
      return series && holds.filter((s) => seriesOf(s).includes(key)).length < series.spotsLeft[role];
    });

  // Checkouts that may be closed to make room: this person's own earlier one,
  // then any whose hold has run out, oldest first. Close none if it won't help.
  const closable = ahead
    .filter((s) => s.status === 'open' && (s.id === previousId || age(s) >= HOLD_MINUTES))
    .sort((a, b) => (b.id === previousId) - (a.id === previousId) || a.created - b.created);
  if (!fits(ahead.filter((s) => !closable.includes(s)))) return false;
  let holds = ahead;
  for (const session of closable) {
    if (fits(holds)) break;
    // If Stripe refuses (it was just paid), that spot stays taken.
    if (await releaseHold(env, session.id)) holds = holds.filter((s) => s !== session);
  }
  return fits(holds);
}

// Closes a checkout so its spot is free again. False if Stripe refuses, e.g.
// because it was just paid.
export async function releaseHold(env, sessionId) {
  try {
    await expireCheckoutSession(env, sessionId);
    return true;
  } catch (error) {
    console.warn('could not close a checkout', error);
    return false;
  }
}
