// A short "New registration" email to REGISTRATION_ALERT_EMAIL (hello@) for each
// paid online registration, with who signed up and how full the series is now,
// so organizers don't have to keep checking the roster. Sent through Resend like
// the welcome email; replying goes straight to the student. Without the
// RESEND_API_KEY secret nothing is sent. Never throws: a failed alert must not
// fail a registration.

import { REGISTRATION_ALERT_EMAIL } from './config.js';
import { formatDate, loadClasses } from './model.js';
import { escapeHtml, sendEmail, VALID_EMAIL } from './welcome-email.js';

const SITE = 'https://nycbalboa.com';

const money = (amount) => `$${Number(amount ?? 0).toFixed(2).replace(/\.00$/, '')}`;

// "Leads 8 of 12 (4 left), follows 9 of 12 (3 left)"
function fullness(s) {
  const part = (role) => `${s.registered[role]} of ${s.caps[role]}${s.spotsLeft[role] ? ` (${s.spotsLeft[role]} left)` : ' (full)'}`;
  return `Leads ${part('Lead')}, follows ${part('Follow')}`;
}

export function buildRegistrationAlert({ name, email, role, rate, amount, pricing, series, testMode = false }) {
  const bundle = series.length > 1;
  const className = bundle ? 'Beginner Balboa 1 + 2 bundle' : series[0].title;
  const from = formatDate(series[0].firstClass, { month: 'short', day: 'numeric' });
  const who = String(name ?? '').trim() || String(email ?? '').trim() || 'Someone';
  const subject = `${testMode ? '[Test] ' : ''}New registration: ${who}, ${role}, ${className} (from ${from})`;

  const details = [
    ['Name', who],
    ['Email', email || '(none)'],
    ['Role', role],
    ['Class', className],
    ['Paid', `${money(amount)} (${rate}, ${String(pricing || 'Advance').toLowerCase()} price, online)`],
  ];
  const counts = series.map((s) => ({ label: s.label, line: fullness(s), roster: `${SITE}/admin/roster?series=${encodeURIComponent(s.key)}` }));

  const text = [
    ...details.map(([k, v]) => `${k}: ${v}`),
    '',
    'Now registered:',
    ...counts.map((c) => `${c.label}: ${c.line}\nRoster: ${c.roster}`),
    '',
    'Reply to this email to write to the student.',
  ].join('\n');

  const html = `<!DOCTYPE html><html><body style="font-family:Georgia,'Times New Roman',serif;font-size:16px;line-height:1.5;color:#2a1d17;">
<table style="border-collapse:collapse;">${details
    .map(([k, v]) => `<tr><td style="padding:2px 12px 2px 0;color:#6b5b4e;">${escapeHtml(k)}</td><td style="padding:2px 0;"><strong>${escapeHtml(v)}</strong></td></tr>`)
    .join('')}</table>
<p style="margin:16px 0 4px;">Now registered:</p>
<ul style="margin:0;padding-left:20px;">${counts
    .map((c) => `<li>${escapeHtml(c.label)}: ${escapeHtml(c.line)} · <a style="color:#7a1f2b;" href="${escapeHtml(c.roster)}">roster</a></li>`)
    .join('')}</ul>
<p style="color:#6b5b4e;font-size:14px;">Reply to this email to write to the student.</p>
</body></html>`;

  return { subject, text, html };
}

export async function sendRegistrationAlert(env, { email, name, role, rate, amount, pricing, seriesKeys, paymentId }) {
  try {
    if (!env.RESEND_API_KEY) return { sent: false, reason: 'not set up' };
    // A fresh read, so the counts include this registration.
    const classes = await loadClasses(env);
    const series = seriesKeys.map((key) => classes.series.find((s) => s.key === key)).filter(Boolean);
    if (series.length !== seriesKeys.length) throw new Error(`series not found: ${seriesKeys.join(', ')}`);
    const message = buildRegistrationAlert({ name, email, role, rate, amount, pricing, series, testMode: classes.mode !== 'live' });
    const studentEmail = String(email ?? '').trim();
    return await sendEmail(env, {
      to: REGISTRATION_ALERT_EMAIL,
      ...message,
      replyTo: VALID_EMAIL.test(studentEmail) ? studentEmail : undefined,
      // The webhook and the thanks page can both get here: one alert per payment.
      idempotencyKey: paymentId ? `alert-${paymentId}` : undefined,
    });
  } catch (error) {
    console.error('registration alert failed', error);
    return { sent: false, reason: String(error?.message || error) };
  }
}
