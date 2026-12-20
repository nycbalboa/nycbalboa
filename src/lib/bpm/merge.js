// The BPM page's personal settings, in the shape that's synced between devices
// (browser localStorage <-> the bpm_settings table in the nycbalboa D1 database).
// Shared by the browser and the server, so plain functions only.
//
// Every item carries t, when it last changed (ms). Merging two copies keeps the
// newer copy of each item, so a change on one device never wipes out a different
// change on another. A deleted item is kept as { v: null, t } so the deletion
// syncs too.
//
// {
//   v: 1,
//   clientId:  { v: 'abc…' | null, t },                    Spotify Client ID
//   last:      { v: { cat, minutes, order, rows, preset } | null, t }   last-used settings
//   saved:     { 'swing|Fast Wednesday': { v: { name, cat, minutes, order, rows, parts? } | null, t } }
//              parts (2–8): [{ label, minutes, order, rows }], a practice plan played in order
//   overrides: { 'spotify:track:…': { v: 213 | null, t } }  exact BPMs
//   history:   [{ t, uris: [...] }]                         last 10 playlists saved to Spotify
// }

const LIMITS = { saved: 300, overrides: 20000, history: 10, uris: 600, text: 200 };

export const emptySettings = () => ({ v: 1, clientId: null, last: null, saved: {}, overrides: {}, history: [] });

const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
const time = (x) => (Number.isFinite(x?.t) && x.t > 0 ? Math.floor(x.t) : 0);
const text = (s, max = LIMITS.text) => (typeof s === 'string' ? s.slice(0, max) : '');
const num = (n) => (Number.isFinite(Number(n)) ? Number(n) : 0);

function cleanRows(rows) {
  return (Array.isArray(rows) ? rows : []).slice(0, 20).map((r) => ({
    min: num(r?.min),
    max: num(r?.max),
    weight: Math.max(0, num(r?.weight)),
  }));
}
// A practice plan with more than one part keeps them in parts, played in order.
// The top-level minutes/order/rows are the first part's, for older copies of the page.
function cleanParts(parts) {
  if (!Array.isArray(parts) || parts.length < 2) return null;
  return parts.slice(0, 8).map((p) => ({
    label: text(p?.label, 60),
    minutes: num(p?.minutes) || 30,
    order: text(p?.order, 20),
    rows: cleanRows(p?.rows),
  }));
}
export function cleanSetting(v) {
  if (!isObj(v)) return null;
  const parts = cleanParts(v.parts);
  return {
    name: text(v.name),
    cat: text(v.cat, 40),
    minutes: num(v.minutes) || 60,
    order: text(v.order, 20),
    rows: cleanRows(v.rows),
    ...(parts ? { parts } : {}),
    ...(v.preset != null ? { preset: text(v.preset) } : {}),
  };
}
function stamped(x, clean) {
  if (!isObj(x) || !time(x)) return null;
  return { v: x.v == null ? null : clean(x.v), t: time(x) };
}

// Accepts anything (e.g. a request body) and returns well-formed, size-limited settings.
export function normalizeSettings(d) {
  const out = emptySettings();
  if (!isObj(d)) return out;
  out.clientId = stamped(d.clientId, (v) => text(v, 100) || null);
  out.last = stamped(d.last, cleanSetting);
  for (const [k, x] of Object.entries(isObj(d.saved) ? d.saved : {}).slice(0, LIMITS.saved)) {
    const s = stamped(x, cleanSetting);
    if (s) out.saved[text(k, 250)] = s;
  }
  for (const [k, x] of Object.entries(isObj(d.overrides) ? d.overrides : {}).slice(0, LIMITS.overrides)) {
    const s = stamped(x, (v) => (num(v) > 0 ? Math.round(num(v)) : null));
    if (s) out.overrides[text(k, 100)] = s;
  }
  out.history = (Array.isArray(d.history) ? d.history : [])
    .filter((h) => time(h) && Array.isArray(h.uris))
    .map((h) => ({ t: time(h), uris: h.uris.slice(0, LIMITS.uris).map((u) => text(u, 100)) }))
    .slice(-LIMITS.history);
  return out;
}

const newer = (a, b) => (!a ? b : !b ? a : b.t > a.t ? b : a);
function mergeMap(a, b) {
  const out = { ...a };
  for (const [k, x] of Object.entries(b)) out[k] = newer(out[k], x);
  return out;
}

export function mergeSettings(a, b) {
  a = normalizeSettings(a);
  b = normalizeSettings(b);
  const history = new Map();
  for (const h of [...a.history, ...b.history]) history.set(h.t, h);
  return {
    v: 1,
    clientId: newer(a.clientId, b.clientId),
    last: newer(a.last, b.last),
    saved: mergeMap(a.saved, b.saved),
    overrides: mergeMap(a.overrides, b.overrides),
    history: [...history.values()].sort((x, y) => x.t - y.t).slice(-LIMITS.history),
  };
}

// Same content, whatever the key order.
export function sameSettings(a, b) {
  const canon = (x) =>
    Array.isArray(x)
      ? x.map(canon)
      : isObj(x)
        ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, canon(x[k])]))
        : x;
  return JSON.stringify(canon(normalizeSettings(a))) === JSON.stringify(canon(normalizeSettings(b)));
}
