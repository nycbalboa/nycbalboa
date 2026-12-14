// POST from the door desk: marks someone as checked in for the series, or
// (with undo=1) clears a check-in made by mistake.

import { getDoorPerson } from '../../../lib/classes/door-auth.js';
import { getEnv } from '../../../lib/classes/env.js';
import { checkInRegistration, undoCheckIn } from '../../../lib/classes/registrations.js';

export const prerender = false;

const seeOther = (location) => new Response(null, { status: 303, headers: { Location: location } });

export async function POST(context) {
  const { request, locals, cookies } = context;
  const env = getEnv(locals);

  let person;
  try {
    person = await getDoorPerson(cookies, env);
  } catch (error) {
    console.error('check-in: could not check access', error);
  }
  if (!person) return seeOther('/admin');

  const form = await request.formData();
  const seriesKey = String(form.get('series') || '');
  const name = String(form.get('name') || '').trim();
  const row = String(form.get('row') || '');
  const ts = String(form.get('ts') || '');
  const undo = form.get('undo') === '1';
  const back = (query) => seeOther(`/admin/desk?series=${encodeURIComponent(seriesKey)}&${query}`);
  const who = {
    row: Number(row),
    seriesKey,
    timestampSerial: ts === '' ? undefined : Number(ts),
    name,
  };

  try {
    const result = undo ? await undoCheckIn(env, who) : await checkInRegistration(env, { ...who, by: person.name });
    if (!result.ok) return back('problem=changed');
  } catch (error) {
    console.error(undo ? 'check-in: could not undo in the sheet' : 'check-in: could not write to the sheet', error);
    return back('problem=unavailable');
  }
  if (undo) return back(`unchecked=${encodeURIComponent(name)}`);
  // The row and timestamp let the "Checked in …" message offer a one-tap Undo.
  const q = new URLSearchParams({ checked: name, row, ts });
  return back(q.toString());
}
