// The welcome email students get after registering (words in
// src/content/welcome-email.md). Sent from hello@nycbalboa.com through Resend
// (secret RESEND_API_KEY on the Worker). Without the secret nothing is sent and
// registration works exactly as before. A blind copy goes to
// WELCOME_BCC_EMAIL (hello@), so organizers see each registration as it happens. Column U ("Welcome email") of the
// Registrations tab notes whether it went out.

import { compiledContent, rawContent } from '../../content/welcome-email.md';
import { batchUpdate, safeCell } from '../google-sheets.js';
import { classesSheetId, CONTACT_EMAIL, isPreview, TIME_ZONE, WELCOME_BCC_EMAIL } from './config.js';
import { formatDate, loadClasses, movedWeeks, timeRange } from './model.js';

const FROM = `NYC Balboa <${CONTACT_EMAIL}>`;
const SITE = 'https://nycbalboa.com';

export const escapeHtml = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// "Jan 6, 13, 20, 27, Feb 3, 10": the month only where it changes.
export function classDates(weeks) {
  let month = '';
  return weeks
    .map((week) => {
      const m = formatDate(week.startsAt, { month: 'short' });
      const d = formatDate(week.startsAt, { day: 'numeric' });
      const label = m === month ? d : `${m} ${d}`;
      month = m;
      return label;
    })
    .join(', ');
}

// The venue as one Google Maps link. Without it, mail apps link bits of the
// address on their own ("481 8th Ave (34" and "th St" as two links).
// The map search uses the part before any "(…)" or ", basement…".
function venueLink(venue) {
  const query = String(venue ?? '').split('(')[0].replace(/,?\s*basement.*$/i, '').trim().replace(/,$/, '');
  const href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
  return `<a href="${escapeHtml(href)}">${escapeHtml(venue)}</a>`;
}

const firstName = (name) => String(name ?? '').trim().split(/\s+/)[0] || 'there';

// Builds the subject, plain text and HTML for one registration.
// series: the series objects from loadClasses (one, or two for a bundle).
export function buildWelcomeEmail({ name, role, rate, series, settings, online, testMode = false }) {
  const [first] = series;
  const bundle = series.length > 1;
  const className = bundle ? 'Beginner Balboa 1 + 2' : first.title;
  const startDay = formatDate(first.firstClass, { weekday: 'short', month: 'short', day: 'numeric' });
  const subject = `${testMode ? '[Test] ' : ''}You're in: ${className} starts ${startDay}`;

  const lines = series.map((s) => ({
    label: s.name,
    dates: classDates(s.weeks),
    skipped: s.skippedDates.length ? `no class ${s.skippedDates.map((d) => formatDate(d, { month: 'short', day: 'numeric' })).join(', ')}` : '',
  }));
  const scheduleText = lines.map((l) => `${l.label}: ${l.dates}${l.skipped ? ` (${l.skipped})` : ''}`).join('\n');
  const scheduleHtml = `<ul>${lines
    .map((l) => `<li><strong>${escapeHtml(l.label)}:</strong> ${escapeHtml(l.dates)}${l.skipped ? ` (${escapeHtml(l.skipped)})` : ''}</li>`)
    .join('')}</ul>`;

  // Classes to come that are at a different studio than usual.
  const moved = series.flatMap((s) => movedWeeks(s)).map((week) => ({
    label: `Different studio on ${formatDate(week.startsAt, { weekday: 'long', month: 'long', day: 'numeric' })} only:`,
    venue: week.venue,
  }));

  const values = {
    moved: moved.map((m) => `${m.label} ${m.venue}.`).join('\n'),
    remaining: moved.length ? ' (all remaining weeks)' : '',
    first_name: firstName(name),
    class: className,
    role: String(role ?? '').toLowerCase(),
    time: first.weeks[0] ? timeRange(first.weeks[0].startsAt, first.weeks[0].endsAt) : '7–8pm',
    venue: settings.venue,
    student: rate === 'Student' ? 'You registered at the student rate, so please bring your student ID to the first class.' : '',
    receipt: online ? 'Stripe emails your payment receipt separately.' : '',
  };

  // Plain text: the Markdown with its formatting taken out.
  let text = rawContent()
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\{\{schedule\}\}/g, scheduleText)
    .replace(/\{\{(\w+)\}\}/g, (_, key) => values[key] ?? '')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, url) => (label.replace(/^https?:\/\//, '') === url.replace(/^https?:\/\//, '') ? url : `${label} (${url})`))
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\\\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  let body = compiledContent()
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<p>\s*\{\{schedule\}\}\s*<\/p>/g, scheduleHtml)
    .replace(/<p>\s*\{\{moved\}\}\s*<\/p>/g, moved.map((m) => `<p><strong>${escapeHtml(m.label)}</strong> ${venueLink(m.venue)}.</p>`).join(''))
    .replace(/<p>\s*\{\{(\w+)\}\}\s*<\/p>/g, (_, key) => (values[key] ? `<p>${escapeHtml(values[key])}</p>` : ''))
    .replace(/\{\{(\w+)\}\}/g, (_, key) => (key === 'venue' ? venueLink(values.venue) : escapeHtml(values[key] ?? '')))
    .replace(/<p>\s*<\/p>/g, '')
    .replace(/<a href=/g, '<a style="color:#7a1f2b;" href=');

  const html = `<!DOCTYPE html><html><body style="margin:0;padding:24px;background:#f7f1e6;">
<div style="max-width:560px;margin:0 auto;background:#fffdf8;border-top:4px solid #7a1f2b;padding:24px 28px;font-family:Georgia,'Times New Roman',serif;font-size:17px;line-height:1.5;color:#2a1d17;">
${body}
</div>
<p style="max-width:560px;margin:12px auto 0;font-family:Georgia,serif;font-size:13px;color:#6b5b4e;text-align:center;"><a href="${SITE}" style="color:#7a1f2b;">nycbalboa.com</a></p>
</body></html>`;

  return { subject, text, html };
}

// Sends through Resend. The payment ID (or row) makes a retry within 24 hours
// a no-op, so the webhook and the thanks page can't send it twice.
export async function sendEmail(env, { to, bcc, subject, text, html, idempotencyKey }) {
  if (!env.RESEND_API_KEY) return { sent: false, reason: 'not set up' };
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
      ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey.slice(0, 256) } : {}),
    },
    body: JSON.stringify({ from: FROM, to: [to], ...(bcc ? { bcc: [bcc] } : {}), reply_to: CONTACT_EMAIL, subject, text, html }),
  });
  const data = await response.json().catch(() => ({}));
  // The same email is already being sent by the other path: not a failure.
  if (response.status === 409 && data.name === 'concurrent_idempotent_requests') return { sent: true, duplicate: true };
  if (!response.ok) throw new Error(`Resend ${response.status}: ${data.message || data.name || 'error'}`);
  return { sent: true, id: data.id };
}

export function stamp(date = new Date()) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: TIME_ZONE, month: 'numeric', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
  }).format(date).replace(',', '');
}

export const VALID_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Sends the welcome email for one registration and notes the result in column
// U of its rows. Never throws: a failed email must not fail a registration.
// rows: the sheet row numbers this registration added (two for a bundle).
export async function sendWelcomeEmail(env, { email, name, role, rate, seriesKeys, rows = [], online, idempotencyKey, skipWelcome = false }) {
  let note;
  try {
    if (skipWelcome) return { sent: false, reason: 'drop-in' };
    if (!VALID_EMAIL.test(String(email ?? '').trim())) return { sent: false, reason: 'no email' };
    if (!env.RESEND_API_KEY) return { sent: false, reason: 'not set up' };
    const classes = await loadClasses(env, { cached: true });
    const series = seriesKeys.map((key) => classes.series.find((s) => s.key === key)).filter(Boolean);
    if (series.length !== seriesKeys.length) throw new Error(`series not found: ${seriesKeys.join(', ')}`);
    const message = buildWelcomeEmail({ name, role, rate, series, settings: classes.settings, online, testMode: classes.mode !== 'live' });
    const result = await sendEmail(env, { to: String(email).trim(), bcc: isPreview(env) ? undefined : WELCOME_BCC_EMAIL, ...message, idempotencyKey });
    if (!result.duplicate) note = `Sent ${stamp()}`;
    return result;
  } catch (error) {
    console.error('welcome email failed', error);
    note = safeCell(`Not sent (${String(error?.message || error).slice(0, 120)})`);
    return { sent: false, reason: String(error?.message || error) };
  } finally {
    if (note && rows.length) {
      await batchUpdate(env, classesSheetId(env), rows.map((row) => ({ range: `Registrations!U${row}`, values: [[note]] }))).catch((error) =>
        console.error('could not note the welcome email in the sheet', error)
      );
    }
  }
}

// Runs work after the response is sent (Cloudflare's waitUntil), so emailing
// never slows the webhook, the thanks page or the door desk.
export function inBackground(locals, promise) {
  const waitUntil = locals?.runtime?.ctx?.waitUntil;
  if (waitUntil) waitUntil.call(locals.runtime.ctx, promise);
  else promise.catch(() => {});
}
