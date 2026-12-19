// Who may use the organizer pages under /admin: anyone signed in (see
// src/lib/auth.js) whose email is on the classes sheet's "Door access" tab.
// The tab is re-checked on every request, so deleting a row removes access.

import { getSignedInEmail, normalizeEmail } from '../auth.js';
import { batchGet } from '../google-sheets.js';
import { classesSheetId } from './config.js';

// Rows of the "Door access" tab: [Google email, Name, Notes, Receives money].
// "Receives money" marks whoever cash is handed to (e.g. Shawn).
export function parseAllowList(rows) {
  const people = new Map();
  for (const row of rows) {
    const email = normalizeEmail(row[0]);
    if (!email.includes('@')) continue;
    const receives = row[3] === true || /^(true|yes|y|x)$/i.test(String(row[3] ?? '').trim());
    people.set(email, { name: String(row[1] || '').trim(), receivesMoney: receives });
  }
  return people;
}

export async function findDoorPerson(env, email) {
  const [rows] = await batchGet(env, classesSheetId(env), ["'Door access'!A2:D"]);
  const people = parseAllowList(rows);
  const key = normalizeEmail(email);
  const entry = people.get(key);
  return entry ? { email: key, name: entry.name || key, receivesMoney: entry.receivesMoney } : null;
}

// { email, person } where person is null if they're signed in but not on the list.
export async function getDoorAccess(cookies, env) {
  const email = await getSignedInEmail(cookies, env);
  if (!email) return { email: null, person: null };
  return { email, person: await findDoorPerson(env, email) };
}

export async function getDoorPerson(cookies, env) {
  return (await getDoorAccess(cookies, env)).person;
}

// Names of the people cash should be handed to ("Receives money" ticked).
export async function moneyReceivers(env) {
  const [rows] = await batchGet(env, classesSheetId(env), ["'Door access'!A2:D"]);
  const names = [...parseAllowList(rows).values()].filter((p) => p.receivesMoney).map((p) => p.name).filter(Boolean);
  return [...new Set(names)];
}
