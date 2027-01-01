// Stripe's "back" link lands here: frees the spot this browser was holding,
// then returns to the registration form.

import { getEnv } from '../../../lib/classes/env.js';
import { CHECKOUT_COOKIE, releaseHold, SESSION_ID } from '../../../lib/classes/holds.js';
import { SERIES_KEY } from '../../../lib/classes/registrations.js';

export const prerender = false;

export async function GET({ url, locals, cookies }) {
  const sessionId = cookies.get(CHECKOUT_COOKIE)?.value ?? '';
  if (SESSION_ID.test(sessionId)) await releaseHold(getEnv(locals), sessionId);
  cookies.delete(CHECKOUT_COOKIE, { path: '/' });
  const series = url.searchParams.get('series') ?? '';
  const query = SERIES_KEY.test(series) ? `series=${series}&` : '';
  return new Response(null, { status: 303, headers: { Location: `/classes?${query}problem=canceled#register` } });
}
