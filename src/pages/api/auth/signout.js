// GET /api/auth/signout?next=/bpm/ : signs out of the site and goes back to next.
import { safeNext, signOut } from '../../../lib/auth.js';

export const prerender = false;

export async function GET(context) {
  signOut(context.cookies);
  const next = safeNext(new URL(context.request.url).searchParams.get('next'));
  return new Response(null, { status: 303, headers: { Location: next } });
}
