// /api/bpm/settings: the signed-in person's BPM page settings, so they're the same
// on every device. Stored in the nycbalboa D1 database (binding DB, table
// bpm_settings, see migrations/). Anyone signed in with Google may keep their own
// settings here; nobody can read or change anyone else's.
//
// GET → { email, data }   PUT (body: settings) → merged { email, data }   DELETE → { email }
// 401 when not signed in, 503 when the database isn't connected (e.g. local preview).

import { getSignedInEmail } from '../../../lib/auth.js';
import { emptySettings, mergeSettings } from '../../../lib/bpm/merge.js';
import { getEnv } from '../../../lib/classes/env.js';

export const prerender = false;

const MAX_BODY = 512 * 1024;
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

async function who(context) {
  const env = getEnv(context.locals);
  const email = await getSignedInEmail(context.cookies, env);
  if (!email) return { problem: json({ error: 'not signed in' }, 401) };
  if (!env.DB) return { problem: json({ error: 'settings storage is not set up' }, 503) };
  return { email, db: env.DB };
}

async function stored(db, email) {
  const row = await db.prepare('SELECT data FROM bpm_settings WHERE email = ?').bind(email).first();
  if (!row) return emptySettings();
  try {
    return JSON.parse(row.data);
  } catch {
    return emptySettings();
  }
}

export async function GET(context) {
  const { email, db, problem } = await who(context);
  if (problem) return problem;
  return json({ email, data: mergeSettings(await stored(db, email), {}) });
}

export async function PUT(context) {
  const { email, db, problem } = await who(context);
  if (problem) return problem;
  const text = await context.request.text();
  if (text.length > MAX_BODY) return json({ error: 'too large' }, 413);
  let incoming;
  try {
    incoming = JSON.parse(text);
  } catch {
    return json({ error: 'not JSON' }, 400);
  }
  // Merge rather than overwrite, so two devices saving at once both keep their changes.
  const merged = mergeSettings(await stored(db, email), incoming);
  await db
    .prepare(
      'INSERT INTO bpm_settings (email, data, updated_at) VALUES (?1, ?2, ?3) ' +
        'ON CONFLICT(email) DO UPDATE SET data = ?2, updated_at = ?3',
    )
    .bind(email, JSON.stringify(merged), Date.now())
    .run();
  return json({ email, data: merged });
}

export async function DELETE(context) {
  const { email, db, problem } = await who(context);
  if (problem) return problem;
  await db.prepare('DELETE FROM bpm_settings WHERE email = ?').bind(email).run();
  return json({ email });
}
