// GET: Google sends people back here after they sign in. This records WHO they
// are; the page they return to decides what they can do.
//
// Organizer sign-ins (from /admin and elsewhere) only work for emails on the classes
// sheet's "Door access" tab. Sign-ins started from the BPM page (/bpm) work for any
// Google account: there a session only lets someone keep their own BPM settings.
// Every organizer page and action re-checks the Door access tab itself, so a
// BPM-only session never opens them.

import {
  createSession,
  emailFromGoogle,
  safeNext,
  SESSION_COOKIE,
  sessionCookieOptions,
  STATE_COOKIE,
} from '../../../../lib/auth.js';
import { findDoorPerson } from '../../../../lib/classes/door-auth.js';
import { getEnv } from '../../../../lib/classes/env.js';

export const prerender = false;

const seeOther = (location) => new Response(null, { status: 303, headers: { Location: location } });

export async function GET(context) {
  const { request, locals, cookies } = context;
  const env = getEnv(locals);
  const url = new URL(request.url);

  let saved = {};
  try {
    saved = JSON.parse(cookies.get(STATE_COOKIE)?.value || '{}');
  } catch {
    saved = {};
  }
  cookies.delete(STATE_COOKIE, { path: '/' });
  const next = safeNext(saved.next);
  const withProblem = (problem) => seeOther(`${next}${next.includes('?') ? '&' : '?'}problem=${problem}`);
  const failed = () => withProblem('signin');

  const code = url.searchParams.get('code');
  if (!code || !saved.state || url.searchParams.get('state') !== saved.state) return failed();

  try {
    const email = await emailFromGoogle(env, url.origin, code);
    const forBpm = next === '/bpm' || next.startsWith('/bpm/') || next.startsWith('/bpm?');
    if (!forBpm && !(await findDoorPerson(env, email))) return withProblem('not-allowed');
    cookies.set(SESSION_COOKIE, await createSession(env, email), sessionCookieOptions(url.protocol === 'https:'));
    return seeOther(next);
  } catch (error) {
    console.error('Google sign-in failed', error);
    return failed();
  }
}
