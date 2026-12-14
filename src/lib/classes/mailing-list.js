// The announcements list: students who ticked "Email me about future classes
// and events" when registering (unticked by default) are added as Resend
// contacts. Unsubscribing is handled by Resend's broadcast emails; we never add
// someone who didn't tick the box, and ticking it again re-subscribes them.
// Registrations column V ("Email list") records the choice.

import { batchUpdate, safeCell } from '../google-sheets.js';
import { CLASSES_SHEET_ID, TIME_ZONE } from './config.js';
import { inBackground, sendWelcomeEmail } from './welcome-email.js';
import { sendRegistrationAlert } from './registration-alert.js';

const RESEND = 'https://api.resend.com';

async function resend(env, path, init = {}) {
  const response = await fetch(`${RESEND}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json', ...init.headers },
  });
  const data = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, data };
}

// Adds (or re-subscribes) one person. RESEND_SEGMENT_ID, if set, also puts
// them in that segment, for broadcasts sent to it.
export async function addToList(env, { email, name }) {
  if (!env.RESEND_API_KEY) throw new Error('not set up');
  const [first_name = '', ...rest] = String(name ?? '').trim().split(/\s+/);
  const person = { first_name, last_name: rest.join(' '), unsubscribed: false };
  const segments = env.RESEND_SEGMENT_ID ? [{ id: env.RESEND_SEGMENT_ID }] : undefined;
  const created = await resend(env, '/contacts', { method: 'POST', body: JSON.stringify({ email, ...person, ...(segments ? { segments } : {}) }) });
  if (created.ok) return;
  // Already a contact: they ticked the box again, so subscribe them again.
  const updated = await resend(env, `/contacts/${encodeURIComponent(email)}`, { method: 'PATCH', body: JSON.stringify(person) });
  if (!updated.ok) throw new Error(`Resend ${updated.status}: ${updated.data.message || created.data.message || 'error'}`);
  if (segments) await resend(env, `/contacts/${encodeURIComponent(email)}/segments/${env.RESEND_SEGMENT_ID}`, { method: 'POST' });
}

const today = () => new Intl.DateTimeFormat('en-US', { timeZone: TIME_ZONE, month: 'numeric', day: 'numeric', year: 'numeric' }).format(new Date());

// Never throws: a list problem must not fail a registration.
async function addIfAsked(env, { announcements, email, name, rows = [] }) {
  if (!announcements || !email) return;
  let note;
  try {
    await addToList(env, { email: String(email).trim(), name });
    note = `Yes, added ${today()}`;
  } catch (error) {
    console.error('could not add to the email list', error);
    note = safeCell(`Yes, but not added yet (${String(error?.message || error).slice(0, 100)})`);
  }
  if (rows.length) {
    await batchUpdate(env, CLASSES_SHEET_ID, rows.map((row) => ({ range: `Registrations!V${row}`, values: [[note]] }))).catch((error) =>
      console.error('could not note the email list in the sheet', error)
    );
  }
}

// Everything that follows a registration, after the response is sent: the
// welcome email, if they asked, the announcements list, and for online
// registrations a heads-up to REGISTRATION_ALERT_EMAIL (door sign-ups are
// added by an organizer, who already knows).
export function afterRegistration(locals, env, registration) {
  inBackground(
    locals,
    Promise.allSettled([
      sendWelcomeEmail(env, registration),
      addIfAsked(env, registration),
      registration.online ? sendRegistrationAlert(env, registration) : null,
    ])
  );
}
