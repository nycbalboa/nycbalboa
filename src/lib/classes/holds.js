// Holds a class spot while someone is on Stripe's checkout page, so two people
// can't both pay for the last one. There's nothing to store: Stripe already
// lists every checkout, and each one closes by itself after HOLD_MINUTES.

import { expireCheckoutSession, listCheckoutSessions } from '../stripe.js';
import { isPreview } from './config.js';

// Stripe's shortest allowed is 30 minutes from when it creates the checkout;
// the extra minute covers clock differences.
export const HOLD_MINUTES = 31;

// Remembers this browser's latest checkout, so going back and trying again
// isn't blocked by the person's own earlier hold.
export const CHECKOUT_COOKIE = 'nycb_checkout';
export const SESSION_ID = /^cs_(test|live)_[A-Za-z0-9]+$/;

const seriesOf = (session) => [session.metadata?.series, session.metadata?.bundle_with].filter(Boolean);

// Call right after creating `mine`. True if it may keep its spot; if not, the
// caller should close it. `classes` must be a fresh read from before this call.
// Checking after creating means that of two people pressing the button at the
// same moment, each sees the other's checkout.
export async function spotIsHeld(env, { classes, seriesKeys, role, mine, previousId }) {
  const since = Math.floor(Date.now() / 1000) - (HOLD_MINUTES + 1) * 60;
  const sessions = await listCheckoutSessions(env, since);
  const ahead = sessions.filter(
    (s) =>
      s.id !== mine.id &&
      s.created <= mine.created &&
      s.metadata?.role === role &&
      (s.metadata?.site === 'preview') === isPreview(env) &&
      // Open = at checkout now. Complete = paid, but counts here only until its
      // row is on the sheet (after that it's in spotsLeft).
      (s.status === 'open' || (s.status === 'complete' && !classes.recordedPayments.has(String(s.payment_intent || s.id))))
  );
  const fits = (holds) =>
    seriesKeys.every((key) => {
      const series = classes.series.find((s) => s.key === key);
      return series && holds.filter((s) => seriesOf(s).includes(key)).length < series.spotsLeft[role];
    });

  if (fits(ahead)) return true;
  // Only this person's own earlier, unfinished checkout is in the way: close it.
  const previous = ahead.find((s) => s.id === previousId && s.status === 'open');
  if (!previous || !fits(ahead.filter((s) => s !== previous))) return false;
  return releaseHold(env, previous.id);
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
