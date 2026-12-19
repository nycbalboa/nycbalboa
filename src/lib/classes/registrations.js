// Writes registrations and waitlist sign-ups to the classes sheet.

import { appendRow, batchGet, batchUpdate, safeCell, updateRange } from '../google-sheets.js';
import { classesSheetId, ROLES, RATES, TIME_ZONE } from './config.js';
import { forgetCachedSheet, isoDate, serialToParts } from './model.js';
import { paymentFee } from '../stripe.js';

// Splits a total in two like the bundle amounts: the first half gets the odd cent.
const halves = (total) => [Math.ceil(total * 50) / 100, Math.floor(total * 50) / 100];
const cents = (n) => Math.round(n * 100) / 100;
// The row an append landed on, from Google's reply ("Registrations!A57:T57" → 57).
const appendedRow = (reply) => Number(String(reply?.updates?.updatedRange ?? '').match(/![A-Z]+(\d+)/)?.[1]) || null;

// Stripe's fee, or null if it can't be read right now (the charge.updated
// webhook or the roster picks those rows up later).
let lastFeeError = null;
async function feeOrNull(env, paymentId, options) {
  try {
    return await paymentFee(env, paymentId, options);
  } catch (error) {
    lastFeeError = String(error?.message || error);
    console.error('could not read the Stripe fee', error);
    return null;
  }
}

function timestamp(date = new Date()) {
  // "12/1/2026 10:00:00" in New York time; the sheet reads it as a date-time.
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: TIME_ZONE,
      year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    })
      .formatToParts(date)
      .map(({ type, value }) => [type, value])
  );
  return `${parts.month}/${parts.day}/${parts.year} ${Number(parts.hour) % 24}:${parts.minute}:${parts.second}`;
}

// Column T (Waiver): who agreed to which version of /waiver, and when.
function waiverCell({ version, agreedAt, by }) {
  if (!version) return '';
  const when = timestamp(agreedAt ? new Date(agreedAt) : new Date());
  return safeCell(by
    ? `Agreed at the door ${when} (version ${version}), ticked by ${by}`
    : `Agreed online ${when} (version ${version})`);
}

// Column V (Email list): did they tick "Email me about future classes and events"?
const listCell = (choice) => (choice === 'yes' ? 'Yes' : choice === 'no' ? 'No' : '');

// A series is known by its start date: "2027-01-06" → "1/6/2027" in the sheet.
export const SERIES_KEY = /^\d{4}-\d{2}-\d{2}$/;
const seriesCell = (key) => {
  const [year, month, day] = key.split('-').map(Number);
  return `${month}/${day}/${year}`;
};
const seriesKeyOf = (serial) => isoDate(serialToParts(serial));

// Every sheet row with this payment ID (a bundle has two: one per series).
async function findPaymentRows(env, paymentId) {
  const [rows] = await batchGet(env, classesSheetId(env), ['Registrations!J2:J']);
  return rows.flatMap((row, index) => (String(row[0] ?? '') === paymentId ? [index + 2] : []));
}

// Records a paid Stripe Checkout Session once. Called from both the webhook and
// the thank-you page; the payment ID check keeps it from being added twice.
// A Balboa 1 + 2 bundle adds a row to each series (half the amount on each),
// so it counts in both series' leads and follows.
export async function recordStripeRegistration(env, session) {
  await forgetCachedSheet(env);
  if (session.payment_status !== 'paid') return { recorded: false, reason: 'unpaid' };

  const meta = session.metadata || {};
  const bundle = Boolean(meta.bundle_with);
  if (
    !SERIES_KEY.test(meta.series || '') ||
    (bundle && !SERIES_KEY.test(meta.bundle_with)) ||
    !ROLES.includes(meta.role) ||
    !RATES.includes(meta.rate)
  ) {
    return { recorded: false, reason: 'not-a-class-registration' };
  }

  const paymentId = String(session.payment_intent || session.id);
  if ((await findPaymentRows(env, paymentId)).length > 0) return { recorded: false, reason: 'already-recorded' };

  const name =
    session.custom_fields?.find((field) => field.key === 'full_name')?.text?.value || session.customer_details?.name || '';
  const total = (session.amount_total ?? 0) / 100;
  const keys = bundle ? [meta.series, meta.bundle_with] : [meta.series];
  const amounts = bundle ? halves(total) : [total];
  // Columns R (Fee) and S (Net): what Stripe kept and what we receive.
  const fee = await feeOrNull(env, paymentId);
  const fees = fee === null ? ['', ''] : bundle ? halves(fee) : [fee];
  const waiver = waiverCell({ version: meta.waiver, agreedAt: meta.waiver_agreed_at });

  const rows = [];
  for (const [i, key] of keys.entries()) {
    const bundleNote = bundle ? `Balboa 1 + 2 bundle (${i + 1} of 2), $${total} in all.` : '';
    const reply = await appendRow(env, classesSheetId(env), 'Registrations!A:V', [
      timestamp(),
      seriesCell(key),
      meta.role,
      meta.rate,
      meta.pricing === 'door' ? 'Door' : 'Advance',
      'Stripe',
      amounts[i],
      safeCell(name),
      safeCell(session.customer_details?.email || ''),
      paymentId,
      session.livemode ? 'live' : 'test',
      'Paid',
      bundleNote,
      '',
      '',
      '',
      bundle ? 'Bundle' : 'Series',
      fees[i],
      fees[i] === '' ? '' : cents(amounts[i] - fees[i]),
      waiver,
      '', // U: welcome email, filled in after sending
      listCell(meta.announcements),
    ]);
    rows.push(appendedRow(reply));
  }
  await forgetCachedSheet(env);
  // For the welcome email, which the caller sends after it has responded.
  const welcome = {
    email: session.customer_details?.email || '',
    name,
    role: meta.role,
    rate: meta.rate,
    seriesKeys: keys,
    rows: rows.filter(Boolean),
    online: true,
    idempotencyKey: `welcome-${paymentId}`,
    announcements: meta.announcements === 'yes',
  };
  // Shown in Stripe's webhook log, to explain a missing fee.
  return { recorded: true, fee, feeError: fee === null ? lastFeeError : null, welcome };
}

// A full refund frees the spot (both spots, for a bundle): the counts only
// include rows marked Paid.
export async function markRefunded(env, paymentId) {
  await forgetCachedSheet(env);
  const rows = await findPaymentRows(env, String(paymentId));
  if (rows.length === 0) return false;
  await batchUpdate(env, classesSheetId(env), rows.map((row) => ({ range: `Registrations!L${row}`, values: [['Refunded']] })));
  await forgetCachedSheet(env);
  return true;
}

export async function addToWaitlist(env, { seriesKey, role, name, email, mode }) {
  await appendRow(env, classesSheetId(env), 'Waitlist!A:H', [
    timestamp(),
    seriesCell(seriesKey),
    role,
    safeCell(name),
    safeCell(email),
    mode,
    false,
    '',
  ]);
}

export const DOOR_METHODS = ['Cash', 'Venmo', 'Card', 'Other'];

// Cash (and "Other") taken at the door has to reach whoever receives the money.
// Venmo and card payments go straight to them, so they never need handing over.
export const HAND_OVER_METHODS = ['Cash', 'Other'];

// A sign-up taken at the door (cash, Venmo, …), added by an organizer: the
// whole series (type "Series"), or one class (type "Drop-in", which doesn't
// take a spot).
export async function addDoorRegistration(env, { seriesKey, partnerKey = null, type = 'Series', role, rate, method, amount, name, email, notes, mode, addedBy, checkIn = false, receivesMoney = false, waiverVersion = '', announcements = false }) {
  await forgetCachedSheet(env);
  const today = timestamp().split(' ')[0];
  const handedOver = !HAND_OVER_METHODS.includes(method)
    ? `Not needed (${method})`
    : receivesMoney
      ? `${today}, received by ${addedBy}`
      : '';
  const dropInNote = type === 'Drop-in' ? ` Drop-in ${today}.` : '';
  // A door bundle adds two rows, like an online one: this series (checked in)
  // and the Balboa 2 after it, half the amount each.
  const bundle = type === 'Bundle' && partnerKey;
  const keys = bundle ? [seriesKey, partnerKey] : [seriesKey];
  const waiver = waiverCell({ version: waiverVersion, by: addedBy || 'an organizer' });
  const amounts = bundle ? [Math.ceil(amount * 50) / 100, Math.floor(amount * 50) / 100] : [amount];
  const rows = [];
  for (const [i, key] of keys.entries()) {
    const bundleNote = bundle ? ` Balboa 1 + 2 bundle (${i + 1} of 2), $${amount} in all.` : '';
    const reply = await appendRow(env, classesSheetId(env), 'Registrations!A:V', [
      timestamp(),
      seriesCell(key),
      role,
      rate,
      'Door',
      method,
      amounts[i],
      safeCell(name),
      safeCell(email),
      '',
      mode,
      'Paid',
      safeCell(`Added at the door by ${addedBy || 'an organizer'}.${dropInNote}${bundleNote}${notes ? ` ${notes}` : ''}`),
      checkIn && i === 0 ? checkInStamp(addedBy) : '',
      safeCell(addedBy || ''),
      safeCell(handedOver),
      bundle ? 'Bundle' : type,
      0, // no Stripe fee at the door
      amounts[i],
      waiver,
      '', // U: welcome email, filled in after sending
      email ? (announcements ? 'Yes' : 'No') : '',
    ]);
    rows.push(appendedRow(reply));
  }
  await forgetCachedSheet(env);
  return { rows: rows.filter(Boolean), seriesKeys: keys };
}

// Who collected a door payment: the "Collected by" column, or for rows added
// before that column existed, the "Added at the door by …" note.
function collectorOf(row) {
  const collected = String(row[14] ?? '').trim();
  if (collected) return collected;
  return String(row[12] ?? '').match(/Added at the door by (.+?)\./)?.[1] ?? 'Unknown';
}

// Cash still to be handed over (grouped by who collected it), plus recent hand-overs.
export async function cashLedger(env, mode) {
  const [rows] = await batchGet(env, classesSheetId(env), ['Registrations!A2:P']);
  const entries = rows
    .map((row, index) => ({ row, rowNumber: index + 2 }))
    .filter(({ row }) =>
      row[4] === 'Door' &&
      row[11] === 'Paid' &&
      String(row[10] ?? '').toLowerCase() === mode &&
      HAND_OVER_METHODS.includes(String(row[5] ?? ''))
    )
    .map(({ row, rowNumber }) => ({
      rowNumber,
      timestampSerial: row[0],
      seriesKey: typeof row[1] === 'number' ? seriesKeyOf(row[1]) : '',
      name: String(row[7] ?? '').trim(),
      method: String(row[5] ?? ''),
      amount: typeof row[6] === 'number' ? row[6] : Number(row[6]) || 0,
      collectedBy: collectorOf(row),
      handedOver: String(row[15] ?? '').trim(),
    }));
  return {
    outstanding: entries.filter((e) => !e.handedOver),
    handedOver: entries.filter((e) => e.handedOver).reverse(),
  };
}

// Marks cash as received. Each item names a row the page showed; the row must
// still be the same person and not yet handed over, or it's skipped.
export async function markHandedOver(env, { items, by }) {
  const [rows] = await batchGet(env, classesSheetId(env), ['Registrations!A2:P']);
  const stamp = safeCell(`${timestamp().split(' ')[0]}, received by ${by}`);
  const data = [];
  for (const item of items) {
    const row = rows[item.row - 2];
    if (!row) continue;
    const samePerson = row[0] === item.timestampSerial && String(row[7] ?? '').trim() === item.name;
    const open = HAND_OVER_METHODS.includes(String(row[5] ?? '')) && !String(row[15] ?? '').trim();
    if (samePerson && open) data.push({ range: `Registrations!P${item.row}`, values: [[stamp]] });
  }
  if (data.length > 0) await batchUpdate(env, classesSheetId(env), data);
  return { updated: data.length, skipped: items.length - data.length };
}

// "12/2/2026 by Natasha": when someone first showed up to the series, and who
// checked them in. (One mark per series, not per class.)
function checkInStamp(by) {
  const [date] = timestamp().split(' ');
  return safeCell(`${date} by ${by || 'an organizer'}`);
}

// Re-reads one Registrations row (A–N) and returns it only if it's still the
// same person in the same series; null if the row is missing or has changed.
async function readSameRow(env, { row, seriesKey, timestampSerial, name }) {
  if (!Number.isInteger(row) || row < 2) return null;
  const [rows] = await batchGet(env, classesSheetId(env), [`Registrations!A${row}:N${row}`]);
  const current = rows[0] || [];
  const sameSeries = typeof current[1] === 'number' && seriesKeyOf(current[1]) === seriesKey;
  const samePerson = current[0] === timestampSerial && String(current[7] ?? '').trim() === name;
  return sameSeries && samePerson ? current : null;
}

// Marks one registration as checked in. The row number comes from the page, so
// the row is re-read and must still be the same person (same series, timestamp
// and name) before anything is written, in case the sheet was edited meanwhile.
export async function checkInRegistration(env, { row, seriesKey, timestampSerial, name, by }) {
  const current = await readSameRow(env, { row, seriesKey, timestampSerial, name });
  if (!current) return { ok: false, reason: 'changed' };
  if (current[11] !== 'Paid') return { ok: false, reason: 'not-paid' };
  if (String(current[13] ?? '').trim()) return { ok: true, already: true };
  await updateRange(env, classesSheetId(env), `Registrations!N${row}`, [[checkInStamp(by)]]);
  return { ok: true };
}

// Clears a check-in made by mistake. Same safety check as checking in: the row
// must still be the same person before anything is written.
export async function undoCheckIn(env, { row, seriesKey, timestampSerial, name }) {
  const current = await readSameRow(env, { row, seriesKey, timestampSerial, name });
  if (!current) return { ok: false, reason: 'changed' };
  if (!String(current[13] ?? '').trim()) return { ok: true, already: true };
  await updateRange(env, classesSheetId(env), `Registrations!N${row}`, [['']]);
  return { ok: true };
}

// Every registration for a series (online, bundle and door), in sheet order,
// for the current Stripe mode. Sheet columns: [timestamp, series start, role,
// rate, paid, method, amount, name, email, payment ID, mode, status, notes,
// checked in, collected by, handed over, type].
export async function seriesRegistrations(env, seriesKey, mode) {
  const [rows] = await batchGet(env, classesSheetId(env), ['Registrations!A2:S']);
  const inSeries = (serial) => typeof serial === 'number' && seriesKeyOf(serial) === seriesKey;
  return rows
    .map((row, index) => ({ row, rowNumber: index + 2 }))
    .filter(({ row }) => inSeries(row[1]) && String(row[10] ?? '').toLowerCase() === mode)
    .map(({ row, rowNumber }) => ({
      rowNumber,
      timestampSerial: row[0],
      role: String(row[2] ?? ''),
      rate: String(row[3] ?? ''),
      paidAt: String(row[4] ?? ''), // Advance or Door
      method: String(row[5] ?? ''),
      amount: row[6],
      name: String(row[7] ?? '').trim(),
      email: String(row[8] ?? '').trim(),
      status: String(row[11] ?? ''),
      notes: String(row[12] ?? ''),
      checkedIn: String(row[13] ?? '').trim(),
      type: String(row[16] ?? '').trim() || 'Series',
      paymentId: String(row[9] ?? '').trim(),
      fee: typeof row[17] === 'number' ? row[17] : null,
      net: typeof row[18] === 'number' ? row[18] : null,
    }));
}

// Fills in Fee and Net (columns R and S) for online payments that don't have
// them yet: rows added before these columns existed, or whose fee Stripe
// hadn't settled when they were recorded. A bundle's fee is split like its amount.
// With onlyPaymentId, just that payment's rows (the Stripe webhook).
export async function fillMissingFees(env, mode, onlyPaymentId = null, feeOptions) {
  await forgetCachedSheet(env);
  const [rows] = await batchGet(env, classesSheetId(env), ['Registrations!A2:S']);
  const byPayment = new Map(); // payment ID → [{ rowNumber, amount }]
  rows.forEach((row, index) => {
    const paymentId = String(row[9] ?? '').trim();
    if (!paymentId.startsWith('pi_') || String(row[10] ?? '').toLowerCase() !== mode) return;
    if (onlyPaymentId && paymentId !== onlyPaymentId) return;
    if (typeof row[17] === 'number' || typeof row[6] !== 'number') return;
    const list = byPayment.get(paymentId) || [];
    list.push({ rowNumber: index + 2, amount: row[6] });
    byPayment.set(paymentId, list);
  });
  const updates = [];
  lastFeeError = null;
  for (const [paymentId, list] of byPayment) {
    const fee = await feeOrNull(env, paymentId, feeOptions);
    if (fee === null) continue;
    const fees = list.length === 2 ? halves(fee) : list.length === 1 ? [fee] : null;
    if (!fees) continue;
    list.forEach(({ rowNumber, amount }, i) =>
      updates.push({ range: `Registrations!R${rowNumber}:S${rowNumber}`, values: [[fees[i], cents(amount - fees[i])]] })
    );
  }
  if (updates.length) await batchUpdate(env, classesSheetId(env), updates);
  return { filled: updates.length, missing: [...byPayment.values()].flat().length - updates.length, error: lastFeeError };
}

// Door sign-ups already entered for a series, newest first, so organizers can
// spot a double entry.
export async function doorRegistrations(env, seriesKey, mode) {
  const all = await seriesRegistrations(env, seriesKey, mode);
  return all.filter((r) => r.paidAt === 'Door' && r.status === 'Paid').reverse();
}
