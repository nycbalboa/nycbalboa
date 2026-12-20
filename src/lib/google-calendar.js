const CALENDAR_ID =
  'cca341fd504d87e8bdc5d22fa803d7237b5d8ad34696729ca076f27f7c36881d@group.calendar.google.com';
const CALENDAR_TIME_ZONE = 'America/New_York';
const CALENDAR_FEED_URL = `https://calendar.google.com/calendar/ical/${encodeURIComponent(CALENDAR_ID)}/public/basic.ics`;

function unfoldLines(source) {
  return source.replace(/\r?\n[ \t]/g, '');
}

function toProperty(match) {
  const parameters = Object.fromEntries(
    (match[1] || '')
      .split(';')
      .filter(Boolean)
      .map((parameter) => {
        const [key, ...value] = parameter.split('=');
        return [key, value.join('=')];
      })
  );

  return { parameters, value: match[2].replace(/\r$/, '') };
}

function readProperty(block, name) {
  const match = block.match(new RegExp(`^${name}(?:;([^:]*))?:(.*)$`, 'm'));
  return match ? toProperty(match) : null;
}

// Every line of a property that can repeat (EXDATE).
function readProperties(block, name) {
  return [...block.matchAll(new RegExp(`^${name}(?:;([^:]*))?:(.*)$`, 'gm'))].map(toProperty);
}

function decodeText(value = '') {
  return value
    .replace(/\\n/gi, ' ')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\')
    .trim();
}

// YSBD events are written by scripts/sync-calendar.mjs with a description like
// "Balboa\nInstructor: Jen\n\n...\n\nRegister: https://...\n\nAuto-synced from
// You Should Be Dancing". Pull out the sign-up link so the site can show a button.
function readYsbd(rawDescription = '') {
  const lines = (rawDescription || '').split(/\\n/i).map(decodeText);
  const fromYsbd = lines.some((line) => /^Auto-synced from You Should Be Dancing/i.test(line));
  if (!fromYsbd) return { fromYsbd: false, signupUrl: null, instructor: null };

  const signupUrl = lines.find((line) => /^Register: https:\/\//i.test(line))?.slice('Register: '.length) || null;
  const instructor = lines.find((line) => /^Instructor: /i.test(line))?.slice('Instructor: '.length) || null;

  return { fromYsbd, signupUrl, instructor };
}

// The event's description as plain text, with line breaks kept. Google stores
// descriptions typed in its editor as HTML, so tags are turned into line breaks
// and links into their address. The sync's bookkeeping lines are left out (the
// Register link is shown as a button instead).
function readDescription(raw = '') {
  if (!raw) return '';
  const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };
  const text = raw
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|ul|ol|h\d)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<a\s[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href, label) => {
      const words = label.replace(/<[^>]+>/g, '').trim();
      const bare = (url) => url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '').toLowerCase();
      if (!words || !/^https?:/i.test(href) || bare(words) === bare(href)) return href;
      return `${words} (${href})`;
    })
    .replace(/<[^>]+>/g, '')
    .replace(/&(amp|lt|gt|quot|apos|nbsp|#39);/g, (_, name) => entities[name]);

  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => !/^Auto-synced from /i.test(line) && !/^Register: https?:\/\//i.test(line))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function timeZoneOffset(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));

  return (
    Date.UTC(
      Number(values.year),
      Number(values.month) - 1,
      Number(values.day),
      Number(values.hour),
      Number(values.minute),
      Number(values.second)
    ) - date.getTime()
  );
}

function localDateToUtc(parts, timeZone) {
  const utcGuess = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second
  );
  const firstPass = new Date(utcGuess);
  const corrected = new Date(utcGuess - timeZoneOffset(firstPass, timeZone));

  return new Date(utcGuess - timeZoneOffset(corrected, timeZone));
}

function parseDate(property) {
  if (!property) return null;

  const value = property.value;
  const allDay = property.parameters.VALUE === 'DATE' || /^\d{8}$/.test(value);
  const match = value.match(
    /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?)?(Z)?$/
  );
  if (!match) return null;

  const parts = {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
    hour: Number(match[4] || 0),
    minute: Number(match[5] || 0),
    second: Number(match[6] || 0),
  };

  if (match[7]) {
    return {
      allDay,
      date: new Date(
        Date.UTC(
          parts.year,
          parts.month - 1,
          parts.day,
          parts.hour,
          parts.minute,
          parts.second
        )
      ),
    };
  }

  return {
    allDay,
    date: localDateToUtc(
      parts,
      property.parameters.TZID || CALENDAR_TIME_ZONE
    ),
  };
}

// The wall-clock parts of a moment in a time zone.
function localParts(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, Number(value)]));
  return { year: values.year, month: values.month, day: values.day, hour: values.hour, minute: values.minute, second: values.second };
}

const WEEKDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const MAX_STEPS = 20000; // stops a rule that never reaches the window

function readRule(value = '') {
  const rule = Object.fromEntries(
    value.split(';').filter(Boolean).map((part) => {
      const [key, ...rest] = part.split('=');
      return [key.toUpperCase(), rest.join('=')];
    })
  );
  const list = (key) => (rule[key] ? rule[key].split(',').filter(Boolean) : []);
  return {
    freq: rule.FREQ,
    interval: Math.max(1, Number(rule.INTERVAL) || 1),
    count: rule.COUNT ? Number(rule.COUNT) : null,
    until: rule.UNTIL ? parseDate({ parameters: {}, value: rule.UNTIL }) : null,
    byDay: list('BYDAY').map((day) => {
      const match = day.match(/^([+-]?\d+)?(SU|MO|TU|WE|TH|FR|SA)$/i);
      return match ? { nth: match[1] ? Number(match[1]) : null, weekday: WEEKDAYS.indexOf(match[2].toUpperCase()) } : null;
    }).filter(Boolean),
    byMonthDay: list('BYMONTHDAY').map(Number).filter(Boolean),
    byMonth: list('BYMONTH').map(Number).filter(Boolean),
    bySetPos: list('BYSETPOS').map(Number).filter(Boolean),
    weekStart: Math.max(0, WEEKDAYS.indexOf((rule.WKST || 'MO').toUpperCase())),
  };
}

// Calendar dates are handled as UTC-midnight Dates, so adding days never
// trips over daylight saving time.
const dayOf = (year, month, day) => new Date(Date.UTC(year, month - 1, day));
const addDays = (date, days) => new Date(date.getTime() + days * 86400000);
const daysInMonth = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();

// The dates in one month that a monthly or yearly rule picks.
function monthDates(rule, year, month, startDay) {
  const length = daysInMonth(year, month);
  let dates = [];
  if (rule.byMonthDay.length) {
    dates = rule.byMonthDay
      .map((n) => (n > 0 ? n : length + 1 + n))
      .filter((n) => n >= 1 && n <= length)
      .map((n) => dayOf(year, month, n));
  } else if (rule.byDay.length) {
    for (const { nth, weekday } of rule.byDay) {
      const matching = [];
      for (let n = 1; n <= length; n++) {
        const date = dayOf(year, month, n);
        if (date.getUTCDay() === weekday) matching.push(date);
      }
      if (nth == null) dates.push(...matching);
      else {
        const pick = nth > 0 ? matching[nth - 1] : matching[matching.length + nth];
        if (pick) dates.push(pick);
      }
    }
  } else if (startDay <= length) {
    dates = [dayOf(year, month, startDay)];
  }
  dates.sort((a, b) => a - b);
  if (rule.bySetPos.length) {
    dates = rule.bySetPos.map((pos) => (pos > 0 ? dates[pos - 1] : dates[dates.length + pos])).filter(Boolean);
  }
  return dates;
}

// The start dates (wall-clock calendar days) a repeating event falls on, in
// order, beginning with its first. Covers what Google Calendar's "Repeat"
// menu writes: daily, weekly (on chosen days), monthly (by date or by "2nd
// Tuesday"/"last Friday") and yearly, with an interval, a count or an end date.
function* ruleDates(rule, first) {
  const startDay = first.getUTCDate();
  if (rule.freq === 'DAILY') {
    for (let date = first; ; date = addDays(date, rule.interval)) {
      if (!rule.byDay.length || rule.byDay.some(({ weekday }) => weekday === date.getUTCDay())) yield date;
    }
  }
  if (rule.freq === 'WEEKLY') {
    const weekdays = rule.byDay.length ? rule.byDay.map(({ weekday }) => weekday) : [first.getUTCDay()];
    const offset = (day) => (day - rule.weekStart + 7) % 7;
    let weekStart = addDays(first, -offset(first.getUTCDay()));
    const order = [...new Set(weekdays)].sort((a, b) => offset(a) - offset(b));
    for (;; weekStart = addDays(weekStart, 7 * rule.interval)) {
      for (const weekday of order) yield addDays(weekStart, offset(weekday));
    }
  }
  if (rule.freq === 'MONTHLY' || rule.freq === 'YEARLY') {
    let year = first.getUTCFullYear();
    let month = first.getUTCMonth() + 1;
    while (year < first.getUTCFullYear() + 100) {
      const months = rule.freq === 'YEARLY' ? (rule.byMonth.length ? rule.byMonth : [first.getUTCMonth() + 1]) : [month];
      for (const m of months) yield* monthDates(rule, year, m, startDay);
      if (rule.freq === 'YEARLY') year += rule.interval;
      else {
        month += rule.interval;
        year += Math.floor((month - 1) / 12);
        month = ((month - 1) % 12) + 1;
      }
    }
  }
}

// Google's id for one occurrence of a repeating event: "<id>_<original start>".
function occurrenceId(baseId, start, allDay) {
  if (!baseId) return null;
  const stamp = allDay
    ? dayKeyUtc(start).replace(/-/g, '')
    : start.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  return `${baseId}_${stamp}`;
}

function dayKeyUtc(date) {
  return date.toISOString().slice(0, 10);
}

function parseEvents(source, { from = null, to = null } = {}) {
  const calendar = unfoldLines(source);
  const blocks = calendar.match(/BEGIN:VEVENT\r?\n[\s\S]*?\r?\nEND:VEVENT/g) || [];
  const horizon = to || new Date(Date.now() + 366 * 86400000);

  // Changed or cancelled single occurrences of a repeating event come as their
  // own blocks with RECURRENCE-ID; the repeating event skips those dates.
  const replaced = new Set();
  for (const block of blocks) {
    const recurrenceId = parseDate(readProperty(block, 'RECURRENCE-ID'));
    if (recurrenceId) replaced.add(`${readProperty(block, 'UID')?.value}|${recurrenceId.date.getTime()}`);
  }

  const events = [];
  for (const block of blocks) {
    const startProperty = readProperty(block, 'DTSTART');
    const start = parseDate(startProperty);
    const end = parseDate(readProperty(block, 'DTEND')) || start;
    const status = readProperty(block, 'STATUS')?.value;
    if (!start || !end || status === 'CANCELLED') continue;

    const uid = readProperty(block, 'UID')?.value || '';
    const baseId = uid.replace(/@google\.com$/i, '') || null;
    const rawDescription = readProperty(block, 'DESCRIPTION')?.value;
    const shared = {
      title: decodeText(readProperty(block, 'SUMMARY')?.value) || 'Untitled event',
      location: decodeText(readProperty(block, 'LOCATION')?.value),
      allDay: start.allDay,
      description: readDescription(rawDescription),
      ...readYsbd(rawDescription),
    };

    const recurrenceId = parseDate(readProperty(block, 'RECURRENCE-ID'));
    const rule = readProperty(block, 'RRULE');
    if (!rule || recurrenceId) {
      events.push({
        ...shared,
        start: start.date,
        end: end.date,
        // Google's event id (the UID before "@google.com"), for linking to the event.
        googleId: recurrenceId ? occurrenceId(baseId, recurrenceId.date, recurrenceId.allDay) : baseId,
      });
      continue;
    }

    // A repeating event: one entry per occurrence inside the window, worked
    // out in the event's own time zone so 7pm stays 7pm across daylight saving.
    const parsedRule = readRule(rule.value);
    if (!['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(parsedRule.freq)) continue;
    const timeZone = startProperty.parameters.TZID || CALENDAR_TIME_ZONE;
    const wall = localParts(start.date, timeZone);
    const duration = end.date.getTime() - start.date.getTime();
    const skipped = new Set(
      readProperties(block, 'EXDATE').flatMap((property) =>
        property.value.split(',').map((value) => parseDate({ ...property, value })?.date.getTime())
      )
    );

    let seen = 0;
    let steps = 0;
    for (const date of ruleDates(parsedRule, dayOf(wall.year, wall.month, wall.day))) {
      const occurrence = localDateToUtc(
        { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate(), hour: wall.hour, minute: wall.minute, second: wall.second },
        timeZone
      );
      if (occurrence < start.date) continue; // BYDAY can name days before the first one
      if (parsedRule.until && occurrence > parsedRule.until.date) break;
      if (parsedRule.count != null && seen >= parsedRule.count) break;
      if (occurrence >= horizon || ++steps > MAX_STEPS) break;
      seen += 1;

      const occurrenceEnd = new Date(occurrence.getTime() + duration);
      if (from && occurrenceEnd <= from) continue;
      if (skipped.has(occurrence.getTime()) || replaced.has(`${uid}|${occurrence.getTime()}`)) continue;
      events.push({
        ...shared,
        start: occurrence,
        end: occurrenceEnd,
        googleId: occurrenceId(baseId, occurrence, start.allDay),
      });
    }
  }
  return events;
}

async function requestCalendarFeed(url = CALENDAR_FEED_URL) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch(url, {
      headers: { Accept: 'text/calendar' },
      signal: controller.signal,
      redirect: 'follow',
    });

    if (!response.ok) {
      const body = await response.text().catch(() => '');
      throw new Error(
        `Calendar returned HTTP ${response.status} ${response.statusText}`.trim() +
          (body ? ` — ${body.slice(0, 200).replace(/\s+/g, ' ').trim()}` : '')
      );
    }

    return await response.text();
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new Error('Calendar request timed out');
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

// Events that overlap [from, to), repeating events included, in start order.
export async function getEvents({ from, to } = {}) {
  try {
    const events = parseEvents(await requestCalendarFeed(), { from, to })
      .filter((event) => from == null || event.end > from)
      .filter((event) => to == null || event.start < to)
      .sort((a, b) => a.start - b.start);

    return { events, error: false, errorMessage: null };
  } catch (error) {
    console.warn(
      `[google-calendar] Unable to load events from ${CALENDAR_FEED_URL}\n` +
        `  reason: ${error.name}: ${error.message}`
    );
    return { events: [], error: true, errorMessage: `${error.name}: ${error.message}` };
  }
}

export async function getUpcomingEvents({ limit, days } = {}) {
  const now = new Date();
  const to = days != null ? new Date(now.getTime() + days * 86400000) : null;
  const result = await getEvents({ from: now, to });
  if (limit != null) result.events = result.events.slice(0, limit);
  return result;
}

// YSBD events with a registration link, for the homepage sign-up card. A weekly
// class shows up once (its next date), so the card stays short.
export function ysbdSignups(events, limit = 4) {
  const seen = new Set();
  return events
    .filter((event) => event.fromYsbd && event.signupUrl)
    .filter((event) => !seen.has(event.title) && seen.add(event.title))
    .slice(0, limit);
}

export { CALENDAR_TIME_ZONE, parseEvents };
