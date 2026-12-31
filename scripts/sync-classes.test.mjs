import assert from 'node:assert/strict';
import test from 'node:test';

import { buildClasses } from '../src/lib/classes/model.js';
import { desiredEvents, sameDayMatch } from './sync-classes.mjs';

// Sheets serial dates: days since 1899-12-30.
const serial = (iso) => (Date.parse(iso + 'T00:00:00Z') - Date.UTC(1899, 11, 30)) / 86_400_000;

const settings = [
  ['', 6, 'series_weeks'],
  ['', '7:00 PM', 'class_start'],
  ['', '8:00 PM', 'class_end'],
  ['', 'New Yorker Hotel, 481 8th Ave', 'venue'],
];
const sheet = (series, weeks = []) => [settings, series, weeks, [], [], []];
const NOW = new Date('2026-12-19T17:00:00Z');

test('one event per class night, skipped dates push the series later', () => {
  const classes = buildClasses(sheet([[serial('2027-01-06'), 1, 'Open', 12, 12, '1/20/2027']]), { now: NOW });
  const events = [...desiredEvents(classes, '2026-12-19').values()];
  assert.deepEqual(
    events.map((e) => e.start.dateTime),
    ['2027-01-06', '2027-01-13', '2027-01-27', '2027-02-03', '2027-02-10', '2027-02-17'].map((d) => `${d}T19:00:00`)
  );
  assert.equal(events[0].summary, 'Beginner Balboa 1 · week 1 of 6');
  assert.equal(events[0].end.dateTime, '2027-01-06T20:00:00');
  assert.equal(events[0].location, 'New Yorker Hotel, 481 8th Ave');
  assert.match(events[0].description, /nycbalboa\.com\/classes/);
  assert.equal(events[0].extendedProperties.private.source, 'beginner-classes');
});

test('a cancelled week (Weeks tab) is skipped too', () => {
  const classes = buildClasses(sheet([[serial('2027-01-06'), 1, 'Open']], [[serial('2027-01-13'), '', '', '', '', true]]), { now: NOW });
  const dates = [...desiredEvents(classes, '2026-12-19').values()].map((e) => e.start.dateTime.slice(0, 10));
  assert.ok(!dates.includes('2027-01-13'));
  assert.equal(dates.length, 6);
});

test('Hidden and Cancelled series stay off the calendar; past nights are left alone', () => {
  const classes = buildClasses(
    sheet([
      [serial('2026-11-25'), 2, 'Open'],
      [serial('2027-02-17'), 2, 'Hidden'],
      [serial('2027-03-31'), 1, 'Cancelled'],
    ]),
    { now: NOW }
  );
  const events = [...desiredEvents(classes, '2026-12-19').values()];
  assert.deepEqual(events.map((e) => e.summary), ['Beginner Balboa 2 · week 5 of 6', 'Beginner Balboa 2 · week 6 of 6']);
});

test('a week with its own location (Weeks tab, column H) uses it, other weeks keep the usual venue', () => {
  const moved = 'Ripley-Grier Studios, 305 West 38th St, #206 (photo ID required)';
  const classes = buildClasses(sheet([[serial('2027-01-06'), 1, 'Open']], [[serial('2027-01-06'), '', '', '', '', false, '', moved]]), { now: NOW });
  const [first, second] = [...desiredEvents(classes, '2026-12-19').values()];
  assert.equal(first.location, moved);
  assert.match(first.description, /^Different studio this week only: Ripley-Grier/);
  assert.equal(second.location, 'New Yorker Hotel, 481 8th Ave');
  assert.doesNotMatch(second.description, /Different studio/);
});

test('ids are stable', () => {
  const a = [...desiredEvents(buildClasses(sheet([[serial('2027-01-06'), 1, 'Open']]), { now: NOW }), '2026-12-19').keys()];
  const b = [...desiredEvents(buildClasses(sheet([[serial('2027-01-06'), 1, 'Open']]), { now: NOW }), '2026-12-19').keys()];
  assert.deepEqual(a, b);
  assert.match(a[0], /^[0-9a-f]{64}$/);
});

test('a hand-entered "Beginner …" event on the same day counts as the same class', () => {
  const ours = { start: { dateTime: '2027-01-06T19:00:00' } };
  assert.ok(sameDayMatch(ours, { summary: 'Beginner Balboa 1', start: { dateTime: '2027-01-06T19:00:00-05:00' } }));
  assert.ok(!sameDayMatch(ours, { summary: 'Balboa Practice', start: { dateTime: '2027-01-06T20:00:00-05:00' } }));
  assert.ok(!sameDayMatch(ours, { summary: 'Beginner Balboa 1', start: { dateTime: '2027-01-13T19:00:00-05:00' } }));
});
