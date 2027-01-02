// Turns the "NYC Balboa Beginner Classes" sheet into the class schedule the site
// shows: which Balboa 1 / Balboa 2 series are open, who teaches each week, prices, and spots left.
// buildClasses() is pure (easy to test); loadClasses() reads the sheet.

import { batchGet } from '../google-sheets.js';
import { stripeMode } from '../stripe.js';
import { classesSheetId, isPreview, RATES, ROLES, TIME_ZONE } from './config.js';

const SHEETS_EPOCH = Date.UTC(1899, 11, 30);

export const SHEET_RANGES = ['Settings!A2:C', 'Series!A2:G', 'Weeks!A2:H', 'Teachers!A2:D', 'Registrations!A2:Q', 'Curriculum!A2:D'];

// ── dates ───────────────────────────────────────────────────────────────────

// Sheets stores dates as days since 1899-12-30 (time of day as the fraction).
export function serialToParts(serial) {
  const d = new Date(SHEETS_EPOCH + Math.round(serial * 1440) * 60_000);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
  };
}

function offsetMs(date, timeZone) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    })
      .formatToParts(date)
      .map(({ type, value }) => [type, value])
  );
  const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour % 24, +parts.minute, +parts.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

// A wall-clock time in New York → the real instant.
export function zonedTime({ year, month, day, hour = 0, minute = 0 }, timeZone = TIME_ZONE) {
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  const first = guess - offsetMs(new Date(guess), timeZone);
  return new Date(guess - offsetMs(new Date(first), timeZone));
}

// The time a page shows the classes as of. On preview builds only,
// ?asof=YYYY-MM-DD shows that day at noon in New York (e.g. to check how
// /classes looks once a series is underway). The live site ignores it.
export function pageNow(env, url) {
  const asof = isPreview(env) ? url.searchParams.get('asof') ?? '' : '';
  const m = asof.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return { now: new Date(), asof: null };
  return { now: zonedTime({ year: +m[1], month: +m[2], day: +m[3], hour: 12 }), asof };
}

export function formatDate(date, options) {
  return new Intl.DateTimeFormat('en-US', { timeZone: TIME_ZONE, ...options }).format(date);
}

export const shortDay = (date) => formatDate(date, { weekday: 'short', month: 'short', day: 'numeric' });
export const longDay = (date) => formatDate(date, { weekday: 'long', month: 'long', day: 'numeric' });
export const clockTime = (date) =>
  formatDate(date, { hour: 'numeric', minute: '2-digit' }).replace(':00', '').replace(' ', '').toLowerCase();

// Neither role gets top billing: each teaching pair is shown in a random order,
// chosen fresh per page load and kept the same everywhere that pair appears.
// Call once per request; the returned function orders one week's teachers.
export function pairOrderer(random = Math.random) {
  const orders = new Map(); // "Jen|Shawn" → ['Shawn', 'Jen']
  return (teachers) => {
    if (teachers.length < 2) return teachers;
    const names = teachers.map((t) => t.name);
    const key = [...names].sort().join('|');
    if (!orders.has(key)) {
      const shuffled = [...names];
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }
      orders.set(key, shuffled);
    }
    const order = orders.get(key);
    return [...teachers].sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name));
  };
}

export const money = (amount) => `$${Number.isInteger(amount) ? amount : amount.toFixed(2)}`;

// "7–8pm", or "11am–12:30pm" when the halves of the day differ.
export function timeRange(start, end) {
  const a = clockTime(start);
  const b = clockTime(end);
  return a.slice(-2) === b.slice(-2) ? `${a.slice(0, -2)}–${b}` : `${a}–${b}`;
}

const pad = (n) => String(n).padStart(2, '0');
export const isoDate = ({ year, month, day }) => `${year}-${pad(month)}-${pad(day)}`;

// "7:00 PM" (text) or 0.7916 (a time-formatted cell) → { hour, minute }
export function parseTime(value, fallback) {
  if (typeof value === 'number') {
    const minutes = Math.round((value % 1) * 1440);
    return { hour: Math.floor(minutes / 60), minute: minutes % 60 };
  }
  const match = String(value ?? '').match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i);
  if (!match) return fallback;
  let hour = Number(match[1]);
  const period = match[3]?.toLowerCase();
  if (period === 'pm' && hour < 12) hour += 12;
  if (period === 'am' && hour === 12) hour = 0;
  return { hour, minute: Number(match[2] || 0) };
}

// ── sheet tabs ──────────────────────────────────────────────────────────────

const toNumber = (value, fallback) => (value === '' || value === undefined || value === null || isNaN(Number(value)) ? fallback : Number(value));
const text = (value) => String(value ?? '').trim();

export const LEVELS = [1, 2];
export const levelName = (level) => `Balboa ${level}`;

// Prices are for a whole series (or the 1 + 2 bundle), from the Settings tab.
// The numbers below are only fallbacks for a missing row; the sheet wins.
export function parseSettings(rows) {
  const byKey = Object.fromEntries(rows.filter((row) => text(row[2])).map((row) => [text(row[2]), row[1]]));
  const num = (key, fallback) => toNumber(byKey[key], fallback);
  const prices = (prefix, fallbacks) =>
    Object.fromEntries(RATES.map((rate, i) => [rate, num(`${prefix}_${rate.toLowerCase()}`, fallbacks[i])]));
  return {
    seriesPrices: {
      advance: prices('price_series_advance', [60, 90]),
      door: prices('price_series_door', [90, 120]),
    },
    bundlePrices: prices('price_bundle', [100, 150]),
    // A 1 + 2 bundle bought at the door (the door desk sells it).
    doorBundlePrices: prices('price_bundle_door', [120, 180]),
    dropInPrices: { Student: num('price_dropin_student', 15), Regular: num('price_dropin_regular', 20) },
    seriesWeeks: Math.max(1, num('series_weeks', 6)),
    defaultCap: num('default_cap', 12),
    classStart: parseTime(byKey.class_start, { hour: 19, minute: 0 }),
    classEnd: parseTime(byKey.class_end, { hour: 20, minute: 0 }),
    advanceCutoffHours: num('advance_cutoff_hours', 1),
    lastRegistrationWeek: Math.max(1, num('last_registration_week', 2)),
    venue: text(byKey.venue) || 'Venue to be announced',
  };
}

// Teachers tab: name, anchor on the Teachers page.
function parseTeachers(rows) {
  return new Map(
    rows
      .filter((row) => text(row[0]))
      .map((row) => {
        const anchor = text(row[1]);
        return [text(row[0]), { name: text(row[0]), href: anchor ? `/teachers#${anchor}` : null }];
      })
  );
}

// Curriculum tab: level, week, topic, details. Missing topics read "Topic TBD".
export const TOPIC_TBD = 'Topic TBD';
export function parseCurriculum(rows, weeks = 6) {
  const curriculum = {};
  for (const level of LEVELS) {
    curriculum[level] = Array.from({ length: weeks }, (_, i) => ({ week: i + 1, topic: TOPIC_TBD, details: '', tbd: true }));
  }
  for (const row of rows) {
    const level = toNumber(String(row[0] ?? '').replace(/\D/g, ''), null);
    const week = toNumber(row[1], null);
    const topic = text(row[2]);
    if (!curriculum[level] || !Number.isInteger(week) || week < 1 || week > weeks || !topic) continue;
    curriculum[level][week - 1] = { week, topic, details: text(row[3]), tbd: /^\[?topic tbd\]?$/i.test(topic) };
  }
  return curriculum;
}

// Registrations: column B is the series' start date, Q the type ("Series",
// "Bundle" or "Drop-in"; blank = Series). Drop-ins don't take a spot.
export const REGISTRATION_TYPES = ['Series', 'Bundle', 'Drop-in'];
function countRegistrations(rows, mode) {
  const counts = new Map(); // seriesKey → { Lead, Follow }
  for (const row of rows) {
    if (typeof row[1] !== 'number') continue;
    if (text(row[11]) !== 'Paid' || text(row[10]).toLowerCase() !== mode) continue;
    if (text(row[16]) === 'Drop-in') continue;
    const role = text(row[2]);
    if (!ROLES.includes(role)) continue;
    const key = isoDate(serialToParts(row[1]));
    const entry = counts.get(key) || { Lead: 0, Follow: 0 };
    entry[role] += 1;
    counts.set(key, entry);
  }
  return counts;
}

// "12/24/2026, 12/31/2026" (or a single date cell) → Set of ISO dates.
function parseSkipped(value) {
  if (typeof value === 'number') return new Set([isoDate(serialToParts(value))]);
  const dates = new Set();
  for (const part of String(value ?? '').split(/[,;\n]+/)) {
    const m = part.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/) || part.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) continue;
    const [y, mo, d] = part.includes('-') ? [+m[1], +m[2], +m[3]] : [+m[3] < 100 ? 2000 + +m[3] : +m[3], +m[1], +m[2]];
    dates.add(isoDate({ year: y, month: mo, day: d }));
  }
  return dates;
}

const addDays = ({ year, month, day }, days) => {
  const d = new Date(Date.UTC(year, month - 1, day + days));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
};

// ── the schedule ────────────────────────────────────────────────────────────

// Sheet tabs → series. Series tab columns: start date (first class), level
// (1 or 2), status (Open / Hidden / Cancelled), lead cap, follow cap, skipped
// dates, notes. A series has `seriesWeeks` weekly classes from its start date;
// a skipped date (in the Series row, or a Weeks row with Cancelled ticked)
// pushes the end a week later.
export function buildClasses(
  [settingsRows, seriesRows, weekRows, teacherRows, registrationRows, curriculumRows = []],
  { now = new Date(), mode = 'test' } = {}
) {
  const settings = parseSettings(settingsRows);
  const teachers = parseTeachers(teacherRows);
  const counts = countRegistrations(registrationRows, mode);
  const curriculum = parseCurriculum(curriculumRows, settings.seriesWeeks);

  const weekByDate = new Map(); // ISO date → { teachers, cancelled, venue }
  for (const row of weekRows) {
    if (typeof row[0] !== 'number') continue;
    const names = [text(row[3]), text(row[4])].filter(Boolean);
    weekByDate.set(isoDate(serialToParts(row[0])), {
      cancelled: row[5] === true,
      venue: text(row[7]) || null, // only when that week is somewhere else
      teachers: names.map((name) => teachers.get(name) || { name, href: null }),
    });
  }

  const todayIso = (() => {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat('en-US', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' })
        .formatToParts(now)
        .map(({ type, value }) => [type, value])
    );
    return `${p.year}-${p.month}-${p.day}`;
  })();

  const allSeries = seriesRows
    .filter((row) => typeof row[0] === 'number' && LEVELS.includes(toNumber(String(row[1] ?? '').replace(/\D/g, ''), null)))
    .map((row) => {
      const start = serialToParts(row[0]);
      const key = isoDate(start);
      const level = toNumber(String(row[1]).replace(/\D/g, ''), 1);
      const status = text(row[2]) || 'Open';
      const skipped = parseSkipped(row[5]);

      const weeks = [];
      const skippedDates = [];
      for (let i = 0; weeks.length < settings.seriesWeeks && i < settings.seriesWeeks + 26; i++) {
        const day = addDays(start, i * 7);
        const date = isoDate(day);
        const info = weekByDate.get(date);
        if (skipped.has(date) || info?.cancelled) {
          skippedDates.push(zonedTime({ ...day, hour: 12 }));
          continue;
        }
        const lesson = curriculum[level][weeks.length];
        weeks.push({
          number: weeks.length + 1,
          date,
          startsAt: zonedTime({ ...day, ...settings.classStart }),
          endsAt: zonedTime({ ...day, ...settings.classEnd }),
          teachers: info?.teachers ?? [],
          venue: info?.venue ?? null,
          topic: lesson.topic,
          topicTbd: lesson.tbd,
        });
      }

      const caps = { Lead: toNumber(row[3], settings.defaultCap), Follow: toNumber(row[4], settings.defaultCap) };
      const registered = counts.get(key) || { Lead: 0, Follow: 0 };
      const spotsLeft = { Lead: Math.max(0, caps.Lead - registered.Lead), Follow: Math.max(0, caps.Follow - registered.Follow) };

      const firstClass = weeks[0].startsAt;
      const lastClass = weeks[weeks.length - 1];
      const closingWeek = weeks[Math.min(settings.lastRegistrationWeek, weeks.length) - 1];
      const registrationClosesAt = closingWeek.startsAt;
      const advanceEndsAt = new Date(firstClass.getTime() - settings.advanceCutoffHours * 3_600_000);
      const pricing = now >= advanceEndsAt ? 'door' : 'advance';
      const prices = settings.seriesPrices[pricing];
      // Which week is on now: how many class days have come (null before the
      // first class day and after the last).
      const running = weeks[0].date <= todayIso && todayIso <= lastClass.date;
      const currentWeek = running ? weeks.filter((w) => w.date <= todayIso).length : null;

      return {
        key,
        level,
        name: levelName(level),
        title: `Beginner ${levelName(level)}`,
        label: `Beginner ${levelName(level)} · from ${formatDate(firstClass, { month: 'short', day: 'numeric' })}`,
        status,
        notes: text(row[6]),
        weeks,
        skippedDates,
        caps,
        registered,
        spotsLeft,
        firstClass,
        lastClassEndsAt: lastClass.endsAt,
        advanceEndsAt,
        registrationClosesAt,
        started: now >= firstClass,
        over: now >= lastClass.endsAt,
        running,
        currentWeek,
        isOpen: status === 'Open' && now < registrationClosesAt,
        pricing,
        prices,
        bundle: null, // filled in below for a Balboa 1 that has a Balboa 2 after it
      };
    })
    .filter((s) => s.status !== 'Hidden')
    .sort((a, b) => a.key.localeCompare(b.key));

  // The 1 + 2 bundle: a Balboa 1 and the next Balboa 2 after it ends.
  // Online it's offered until Balboa 1's advance prices end; the door desk
  // can sell it at doorPrices while that Balboa 1 is the door series.
  for (const s of allSeries) {
    if (s.level !== 1 || s.status === 'Cancelled') continue;
    const partner = allSeries.find((p) => p.level === 2 && p.status !== 'Cancelled' && p.firstClass >= s.lastClassEndsAt);
    if (!partner) continue;
    const spotsLeft = { Lead: Math.min(s.spotsLeft.Lead, partner.spotsLeft.Lead), Follow: Math.min(s.spotsLeft.Follow, partner.spotsLeft.Follow) };
    const separate = Object.fromEntries(RATES.map((rate) => [rate, settings.seriesPrices.advance[rate] * 2]));
    s.bundle = {
      partnerKey: partner.key,
      partner,
      prices: settings.bundlePrices,
      doorPrices: settings.doorBundlePrices,
      separate,
      available: s.isOpen && s.pricing === 'advance' && partner.status === 'Open',
      spotsLeft,
    };
  }

  const series = allSeries.filter((s) => s.status !== 'Cancelled');
  const openSeries = series.filter((s) => s.isOpen);
  const nextLevel1 = series.find((s) => s.level === 1 && !s.started) ?? null;
  const running = series.find((s) => s.running) ?? null;
  // A Balboa 1 that has started but still takes sign-ups (until week 2).
  const lateJoin = series.find((s) => s.level === 1 && s.started && s.isOpen) ?? null;
  return {
    settings,
    curriculum,
    series,
    openSeries,
    // What the homepage and /classes lead with: a Balboa 1 that's underway but
    // can still be joined (week 1), then the next Balboa 1 if it's open,
    // otherwise whatever is open soonest.
    featured: lateJoin ?? (nextLevel1?.isOpen ? nextLevel1 : null) ?? openSeries[0] ?? null,
    nextLevel1,
    running,
    mode,
    // Payments already on the sheet, so a paid checkout isn't counted twice
    // (empty on cached reads, which leave payment IDs out).
    recordedPayments: new Set(registrationRows.map((row) => text(row[9])).filter(Boolean)),
  };
}

// Classes still to come that are somewhere other than the usual venue (Weeks
// tab, "Location" column).
export const movedWeeks = (series, now = new Date()) => series.weeks.filter((week) => week.venue && week.endsAt > now);

// ── sheet cache ─────────────────────────────────────────────────────────────
// Google Sheets allows about 60 reads a minute for our service account, so busy
// public pages (homepage, /classes) share one read per minute instead of reading
// on every visit. Counts can lag by up to a minute; checkout and the organizer
// pages always read fresh. Two layers: this server instance's memory, then
// Cloudflare's cache (shared by instances in the same data center).
//
// Each read is also kept as a backup for a day. It's only used when Google can't
// be reached, so visitors see a slightly old schedule instead of an error.
const CACHE_SECONDS = 60;
const BACKUP_SECONDS = 24 * 60 * 60;
const EDGE_CACHE_KEY = 'https://nycbalboa.com/__internal/classes-sheet-cache'; // + ?sheet=<id>, so a preview's test sheet never mixes with the live one
let memory = null; // { raw, at, sheetId }
// Bumped whenever the site writes to the sheet, so a read that started before
// the write isn't saved as the cached copy when it finishes.
let generation = 0;

const edgeKeyFor = (sheetId) => `${EDGE_CACHE_KEY}?sheet=${encodeURIComponent(sheetId)}`;
const backupKeyFor = (sheetId) => `${edgeKeyFor(sheetId)}&copy=backup`;

function edgeCache() {
  return typeof caches !== 'undefined' && caches.default ? caches.default : null;
}

// A saved { raw, at, sheetId } if there is one and it's young enough, else null.
async function readSaved(key, maxAgeSeconds) {
  try {
    const hit = await edgeCache()?.match(key);
    const saved = hit ? await hit.json() : null;
    return saved && Date.now() - saved.at < maxAgeSeconds * 1000 ? saved : null;
  } catch {
    return null; // Cache trouble just means there's no copy.
  }
}

async function save(key, copy, seconds) {
  const headers = { 'Content-Type': 'application/json', 'Cache-Control': `max-age=${seconds}` };
  await edgeCache()?.put(key, new Response(JSON.stringify(copy), { headers })).catch(() => {});
}

// Saved copies keep only the Registrations columns that countRegistrations()
// uses (series, role, mode, status, type), never names, emails or notes.
const COUNTED_COLUMNS = [1, 2, 10, 11, 16];
const REGISTRATIONS = SHEET_RANGES.findIndex((range) => range.startsWith('Registrations!'));
const withoutPersonalDetails = (raw) =>
  raw.map((rows, i) =>
    i === REGISTRATIONS ? rows.map((row) => row.map((cell, column) => (COUNTED_COLUMNS.includes(column) ? cell : ''))) : rows
  );

async function readSheetCached(env, readFresh) {
  const sheetId = classesSheetId(env);
  const fromMemory = (seconds) => (memory?.sheetId === sheetId && Date.now() - memory.at < seconds * 1000 ? memory : null);

  const recent = fromMemory(CACHE_SECONDS) ?? (await readSaved(edgeKeyFor(sheetId), CACHE_SECONDS));
  if (recent) {
    memory = recent;
    return recent.raw;
  }

  // Each visit does its own read: Cloudflare can cancel a visit's work when the
  // visitor leaves, so visits must not wait on each other's reads.
  const startedAt = generation;
  let raw;
  try {
    raw = withoutPersonalDetails(await readFresh());
  } catch (error) {
    const backup = fromMemory(BACKUP_SECONDS) ?? (await readSaved(backupKeyFor(sheetId), BACKUP_SECONDS));
    if (!backup) throw error;
    console.warn(`classes sheet read failed; using the copy from ${new Date(backup.at).toISOString()}`, error);
    return backup.raw;
  }
  if (startedAt !== generation) return raw; // the sheet changed meanwhile: use it, don't cache it
  const copy = { raw, at: Date.now(), sheetId };
  memory = copy;
  await Promise.all([save(edgeKeyFor(sheetId), copy, CACHE_SECONDS), save(backupKeyFor(sheetId), copy, BACKUP_SECONDS)]);
  return raw;
}

// After the site itself writes to the sheet, stop serving the old copy: drop
// this instance's copy and Cloudflare's shared one (in this data center), so
// the next visit reads fresh counts. The backup stays, in case that read fails.
export async function forgetCachedSheet(env) {
  memory = null;
  generation += 1;
  const edge = edgeCache();
  if (!edge || !env) return;
  try {
    await edge.delete(edgeKeyFor(classesSheetId(env)));
  } catch {
    // At worst the old copy expires within a minute.
  }
}

// cached: true for busy public pages; leave it off where counts must be exact
// (checkout, organizer pages).
export async function loadClasses(env, { now = new Date(), cached = false } = {}) {
  const readFresh = () => batchGet(env, classesSheetId(env), SHEET_RANGES);
  const raw =
    env.CLASSES_SAMPLE_DATA === 'true'
      ? (await import('./sample-data.js')).sampleSheet() // anchored to the real today, so ?asof moves the view, not the data
      : cached
        ? await readSheetCached(env, readFresh)
        : await readFresh();
  return buildClasses(raw, { now, mode: stripeMode(env) });
}

// Series an organizer can take door sign-ups for: open and not over yet.
// (Online sign-up closes at week 2; the door desk doesn't.)
export function doorSeries(classes, now = new Date()) {
  return classes.series.filter((s) => s.status === 'Open' && now < s.lastClassEndsAt);
}
