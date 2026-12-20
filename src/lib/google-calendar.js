const CALENDAR_ID =
  'cca341fd504d87e8bdc5d22fa803d7237b5d8ad34696729ca076f27f7c36881d@group.calendar.google.com';
const CALENDAR_TIME_ZONE = 'America/New_York';
const CALENDAR_FEED_URL = `https://calendar.google.com/calendar/ical/${encodeURIComponent(CALENDAR_ID)}/public/basic.ics`;

function unfoldLines(source) {
  return source.replace(/\r?\n[ \t]/g, '');
}

function readProperty(block, name) {
  const match = block.match(new RegExp(`^${name}(?:;([^:]*))?:(.*)$`, 'm'));
  if (!match) return null;

  const parameters = Object.fromEntries(
    (match[1] || '')
      .split(';')
      .filter(Boolean)
      .map((parameter) => {
        const [key, ...value] = parameter.split('=');
        return [key, value.join('=')];
      })
  );

  return { parameters, value: match[2] };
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
    .filter((line) => !/^Auto-synced from You Should Be Dancing/i.test(line) && !/^Register: https?:\/\//i.test(line))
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

function parseEvents(source) {
  const calendar = unfoldLines(source);
  const blocks = calendar.match(/BEGIN:VEVENT\r?\n[\s\S]*?\r?\nEND:VEVENT/g) || [];

  return blocks
    .map((block) => {
      const start = parseDate(readProperty(block, 'DTSTART'));
      const end = parseDate(readProperty(block, 'DTEND')) || start;
      const status = readProperty(block, 'STATUS')?.value;

      if (!start || !end || status === 'CANCELLED') return null;

      return {
        title: decodeText(readProperty(block, 'SUMMARY')?.value) || 'Untitled event',
        location: decodeText(readProperty(block, 'LOCATION')?.value),
        start: start.date,
        end: end.date,
        allDay: start.allDay,
        // Google's event id (the UID before "@google.com"), for linking to the event.
        googleId: readProperty(block, 'UID')?.value?.replace(/@google\.com$/i, '') || null,
        description: readDescription(readProperty(block, 'DESCRIPTION')?.value),
        ...readYsbd(readProperty(block, 'DESCRIPTION')?.value),
      };
    })
    .filter(Boolean);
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

export async function getUpcomingEvents({ limit, days } = {}) {
  try {
    const now = new Date();
    const cutoff = days != null ? new Date(now.getTime() + days * 86400000) : null;
    let events = parseEvents(await requestCalendarFeed())
      .filter((event) => event.end > now)
      .filter((event) => cutoff == null || event.start < cutoff)
      .sort((a, b) => a.start - b.start);
    if (limit != null) events = events.slice(0, limit);

    return { events, error: false, errorMessage: null };
  } catch (error) {
    console.warn(
      `[google-calendar] Unable to load upcoming events from ${CALENDAR_FEED_URL}\n` +
        `  reason: ${error.name}: ${error.message}`
    );
    return { events: [], error: true, errorMessage: `${error.name}: ${error.message}` };
  }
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

export { CALENDAR_TIME_ZONE };
