// /api/bpm/library: the published BPM song list, so everyone's /bpm page has the
// songs without reading the BPM playlists from Spotify themselves (Spotify may not
// let other people's sign-ins read them). Stored in the nycbalboa D1 database
// (binding DB, tables bpm_library and bpm_publishers, see migrations/).
//
// GET ?since=<ms>  → { updated, canPublish, library? }  (library left out when the
//                    caller's copy, updated at <since>, is already the newest)
// PUT (body: { updated, songs }) → { updated, count }   only for emails in bpm_publishers
// 503 when the database isn't connected (e.g. local preview).

import { getSignedInEmail } from '../../../lib/auth.js';
import { normalizeLibrary } from '../../../lib/bpm/library.js';
import { getEnv } from '../../../lib/classes/env.js';

export const prerender = false;

const MAX_BODY = 1.8 * 1024 * 1024; // D1 keeps up to 2 MB in one value
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

async function canPublish(db, email) {
  if (!email) return false;
  return !!(await db.prepare('SELECT 1 FROM bpm_publishers WHERE email = ?').bind(email.toLowerCase()).first());
}

export async function GET(context) {
  const env = getEnv(context.locals);
  if (!env.DB) return json({ error: 'song list storage is not set up' }, 503);
  const email = await getSignedInEmail(context.cookies, env);
  const since = Number(new URL(context.request.url).searchParams.get('since')) || 0;
  const row = await env.DB.prepare("SELECT data, updated_at FROM bpm_library WHERE id = 'main'").first();
  const body = { updated: row?.updated_at || 0, canPublish: await canPublish(env.DB, email) };
  if (row && row.updated_at > since) {
    try {
      body.library = normalizeLibrary(JSON.parse(row.data));
    } catch {
      // A damaged row is treated as no published list.
    }
  }
  return json(body);
}

export async function PUT(context) {
  const env = getEnv(context.locals);
  if (!env.DB) return json({ error: 'song list storage is not set up' }, 503);
  const email = await getSignedInEmail(context.cookies, env);
  if (!email) return json({ error: 'not signed in' }, 401);
  if (!(await canPublish(env.DB, email))) return json({ error: 'not allowed to publish' }, 403);
  const text = await context.request.text();
  if (text.length > MAX_BODY) return json({ error: 'too large' }, 413);
  let library;
  try {
    library = normalizeLibrary(JSON.parse(text));
  } catch {
    return json({ error: 'not JSON' }, 400);
  }
  if (!library.songs.length) return json({ error: 'no songs' }, 400);
  await env.DB.prepare(
    "INSERT INTO bpm_library (id, data, updated_at, updated_by) VALUES ('main', ?1, ?2, ?3) " +
      'ON CONFLICT(id) DO UPDATE SET data = ?1, updated_at = ?2, updated_by = ?3',
  )
    .bind(JSON.stringify(library), library.updated, email.toLowerCase())
    .run();
  return json({ updated: library.updated, count: library.songs.length });
}
