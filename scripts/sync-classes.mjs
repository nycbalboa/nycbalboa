#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────────────────
// Beginner classes → Google Calendar sync.
//
// Reads the live "NYC Balboa Website Database" sheet (Settings, Series, Weeks…)
// and writes one calendar event per upcoming class night of every series that
// isn't Hidden or Cancelled. The dates come from buildClasses() in
// src/lib/classes/model.js — the same code /classes uses — so skipped dates,
// cancelled weeks and the pushed-back end of a series always match the site.
//
// Tagged `source=beginner-classes`, so it reconciles independently of the YSBD
// and practice syncs and shares their safety properties.
//
// SAFETY:
//   • Dry-run by default; pass --apply to write.
//   • If the sheet can't be read (or lists no series at all), abort with no changes.
//   • Only touches its own `beginner-classes`-tagged events, and only deletes
//     ones dated today-or-later (a series hidden/cancelled → its future events go).
//   • Skips creating a copy of a class someone already hand-entered
//     (a "Beginner Bal…" event on the same day). Hand-entered events are never edited.
//   • Skips quietly (exit 0) if credentials are absent.
//   • Runs from GitHub Actions only, never from the website, so Cloudflare
//     preview builds can't reach the calendar. It always reads the LIVE sheet.
//
// Env: GOOGLE_SERVICE_ACCOUNT_KEY, CALENDAR_ID (same as the other syncs).
// Usage: node scripts/sync-classes.mjs [--apply]
// Install deps: npm install --prefix scripts
// ─────────────────────────────────────────────────────────────────────────

import crypto from 'node:crypto';

import { LIVE_CLASSES_SHEET_ID, TIME_ZONE } from '../src/lib/classes/config.js';
import { SHEET_RANGES, buildClasses, formatDate } from '../src/lib/classes/model.js';

const SOURCE_TAG = 'beginner-classes';
const CLASSES_URL = 'https://nycbalboa.com/classes';
const APPLY = process.argv.includes('--apply');
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

// Wall-clock "YYYY-MM-DDTHH:MM:00" in New York for a Date.
function localDateTime(date) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(date)
      .map(({ type, value }) => [type, value])
  );
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00`;
}

export const eventId = (seriesKey, date) => sha(`beginner-classes|${seriesKey}|${date}`);

// One event per class night. `series` and `week` are buildClasses() objects.
export function buildEvent(series, week, usualVenue) {
  const venue = week.venue || usualVenue;
  const lines = [
    ...(week.venue ? [`Different studio this week only: ${week.venue}.`, ''] : []),
    `Class ${week.number} of ${series.weeks.length} in the ${series.title} series that starts ${formatDate(series.firstClass, { month: 'short', day: 'numeric' })}.`,
  ];
  if (!week.topicTbd) lines.push(`Topic: ${week.topic}`);
  const teachers = week.teachers.map((t) => t.name).filter(Boolean);
  if (teachers.length) lines.push(`Teachers: ${teachers.join(' & ')}`);
  if (series.level === 2) lines.push('', 'For dancers who have taken Balboa 1.');
  lines.push('', `Sign up and details: ${CLASSES_URL}`, '', 'Auto-synced from the NYC Balboa classes sheet.');

  const summary = `${series.title} · week ${week.number} of ${series.weeks.length}`;
  const start = localDateTime(week.startsAt);
  const end = localDateTime(week.endsAt);
  const hash = sha([summary, lines.join('\n'), venue, start, end].join('|')).slice(0, 16);
  return {
    id: eventId(series.key, week.date),
    summary,
    location: venue || undefined,
    description: lines.join('\n'),
    start: { dateTime: start, timeZone: TIME_ZONE },
    end: { dateTime: end, timeZone: TIME_ZONE },
    source: { title: 'NYC Balboa classes', url: CLASSES_URL },
    extendedProperties: { private: { source: SOURCE_TAG, contentHash: hash } },
  };
}

// Every upcoming class night (today or later) of every series on the calendar.
// buildClasses()'s `series` already leaves out Hidden and Cancelled series.
export function desiredEvents(classes, today) {
  const desired = new Map();
  for (const series of classes.series) {
    for (const week of series.weeks) {
      if (week.date < today) continue;
      const ev = buildEvent(series, week, classes.settings.venue);
      desired.set(ev.id, ev);
    }
  }
  return desired;
}

const eventLocalDate = (s) => (s?.dateTime || s?.date || '').slice(0, 10);
export function sameDayMatch(ours, hand) {
  if (eventLocalDate(ours.start) !== eventLocalDate(hand.start)) return false;
  return /\bbeginner\s+bal/i.test(hand.summary || ''); // e.g. "Beginner Balboa 1"
}

function todayStr() {
  return localDateTime(new Date()).slice(0, 10);
}

async function main() {
  const keyRaw = process.env.GOOGLE_SERVICE_ACCOUNT_KEY?.trim();
  const calendarId = process.env.CALENDAR_ID?.trim();
  if (!keyRaw || !calendarId) {
    console.error('GOOGLE_SERVICE_ACCOUNT_KEY and/or CALENDAR_ID not set — skipping classes sync.');
    process.exit(0);
  }

  const { google } = await import('googleapis');
  const key = JSON.parse(keyRaw);
  const auth = new google.auth.JWT({
    email: key.client_email,
    key: key.private_key,
    scopes: ['https://www.googleapis.com/auth/calendar', 'https://www.googleapis.com/auth/spreadsheets.readonly'],
  });
  const sheets = google.sheets({ version: 'v4', auth });
  const calendar = google.calendar({ version: 'v3', auth });

  // 1. Read the sheet (raw values, dates as serial numbers, like the site). Any failure → abort.
  let classes;
  let seriesRows = 0;
  try {
    const res = await sheets.spreadsheets.values.batchGet({
      spreadsheetId: LIVE_CLASSES_SHEET_ID,
      ranges: SHEET_RANGES,
      valueRenderOption: 'UNFORMATTED_VALUE',
      dateTimeRenderOption: 'SERIAL_NUMBER',
    });
    const rows = (res.data.valueRanges || []).map((r) => r.values || []);
    seriesRows = rows[1]?.length || 0;
    classes = buildClasses(rows);
  } catch (err) {
    console.error('Could not read the classes sheet — aborting without changes:', err.message);
    process.exit(1);
  }
  if (!seriesRows) {
    console.error('The Series tab lists no series — aborting without changes.');
    process.exit(1);
  }

  const today = todayStr();
  const desired = desiredEvents(classes, today);
  console.error(`Sheet: ${classes.series.length} series on the calendar, ${desired.size} upcoming class nights.`);

  // 2. List events from today on; split ours vs hand-entered.
  const dates = [...desired.values()].map((e) => e.start.dateTime.slice(0, 10)).sort();
  const hi = dates[dates.length - 1] || today;
  const plusDays = (d, n) => {
    const x = new Date(d + 'T00:00:00Z');
    x.setUTCDate(x.getUTCDate() + n);
    return x.toISOString().slice(0, 10);
  };
  const timeMin = `${plusDays(today, -1)}T00:00:00Z`;
  const timeMax = `${plusDays(hi, 400)}T00:00:00Z`; // far enough to catch our events for a series pushed later

  const existing = new Map();
  const handEntered = [];
  let pageToken;
  do {
    const res = await calendar.events.list({
      calendarId,
      timeMin,
      timeMax,
      singleEvents: true,
      maxResults: 250,
      pageToken,
    });
    for (const ev of res.data.items || []) {
      if (ev.status === 'cancelled') continue;
      const source = ev.extendedProperties?.private?.source;
      if (source === SOURCE_TAG) existing.set(ev.id, ev);
      else if (!source) handEntered.push(ev); // other syncs' events are neither ours nor hand-entered
    }
    pageToken = res.data.nextPageToken;
  } while (pageToken);

  // 3. Skip any class a human already put on the calendar.
  const skipped = [];
  for (const [id, ev] of [...desired]) {
    const match = handEntered.find((h) => sameDayMatch(ev, h));
    if (match) {
      desired.delete(id);
      skipped.push({ ev, by: match.creator?.email || 'someone' });
    }
  }

  // 4. Reconcile. Deletes limited to our events dated today-or-later.
  const toInsert = [];
  const toUpdate = [];
  for (const [id, ev] of desired) {
    const cur = existing.get(id);
    if (!cur) toInsert.push(ev);
    else if (cur.extendedProperties?.private?.contentHash !== ev.extendedProperties.private.contentHash) toUpdate.push(ev);
  }
  const toDelete = [...existing.values()].filter((ev) => !desired.has(ev.id) && eventLocalDate(ev.start) >= today);

  // 5. Report + (optionally) apply.
  const label = (ev) => `${(ev.start?.dateTime || ev.start?.date || '').slice(0, 16)}  ${ev.summary}`;
  console.error(`\n${APPLY ? 'APPLYING' : 'DRY RUN'} — planned changes:`);
  console.error(`  create: ${toInsert.length}`);
  toInsert.forEach((e) => console.error(`    + ${label(e)}`));
  console.error(`  update: ${toUpdate.length}`);
  toUpdate.forEach((e) => console.error(`    ~ ${label(e)}`));
  console.error(`  delete: ${toDelete.length}`);
  toDelete.forEach((e) => console.error(`    - ${label(e)}`));
  console.error(`  skip (hand-entered already exists): ${skipped.length}`);
  skipped.forEach((s) => console.error(`    = ${label(s.ev)}  (kept ${s.by}'s)`));

  if (!APPLY) {
    console.error('\nDry run — no changes written. Re-run with --apply to commit.');
    return;
  }
  for (const ev of toInsert) {
    // A deleted event's id stays reserved (a "tombstone"), so a class that comes
    // back 409s on insert: restore it by updating in place instead.
    try {
      await calendar.events.insert({ calendarId, requestBody: ev });
    } catch (err) {
      if (err.code === 409) await calendar.events.update({ calendarId, eventId: ev.id, requestBody: ev });
      else throw err;
    }
  }
  for (const ev of toUpdate) await calendar.events.update({ calendarId, eventId: ev.id, requestBody: ev });
  for (const ev of toDelete) await calendar.events.delete({ calendarId, eventId: ev.id });
  console.error(`\nDone. Created ${toInsert.length}, updated ${toUpdate.length}, deleted ${toDelete.length}.`);
}

// Run only when invoked directly (so tests can import the helpers above).
if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error('\nClasses sync failed:', err.message);
    process.exit(1);
  });
}
