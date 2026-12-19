// POST /api/auth/preview-signin : organizer sign-in on preview builds only
// (see previewSignInConfigured in src/lib/auth.js). Email must be on the TEST
// sheet's "Door access" tab, plus the shared PREVIEW_ADMIN_PASSWORD.

import { createSession, normalizeEmail, previewPasswordMatches, previewSignInConfigured, SESSION_COOKIE, sessionCookieOptions } from '../../../lib/auth.js';
import { findDoorPerson } from '../../../lib/classes/door-auth.js';
import { getEnv } from '../../../lib/classes/env.js';

export const prerender = false;

const seeOther = (location) => new Response(null, { status: 303, headers: { Location: location } });

export async function POST({ request, locals, cookies }) {
  const env = getEnv(locals);
  if (!previewSignInConfigured(env)) return new Response('Not found', { status: 404 });

  const form = await request.formData();
  const email = normalizeEmail(form.get('email'));
  if (!email || !(await previewPasswordMatches(env, form.get('password')))) return seeOther('/admin?problem=preview-password');
  try {
    if (!(await findDoorPerson(env, email))) return seeOther('/admin?problem=not-allowed');
  } catch (error) {
    console.error('preview sign-in: could not check access', error);
    return seeOther('/admin?problem=signin');
  }
  cookies.set(SESSION_COOKIE, await createSession(env, email), sessionCookieOptions(new URL(request.url).protocol === 'https:'));
  return seeOther('/admin/desk');
}
