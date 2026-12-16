// The BPM page's personal settings, kept in this browser (localStorage) in the
// synced shape described in merge.js. Every change is time-stamped so it can be
// merged with other devices (see sync.js). The song list itself is not here: it's
// re-read from Spotify on each device.

import { emptySettings, mergeSettings, normalizeSettings } from './merge.js';

const KEY = 'bpm.settings';
const listeners = new Set();
const keyOf = (s) => `${s.cat}|${s.name}`;

let data = load();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return normalizeSettings(JSON.parse(raw));
  } catch {
    // Fall through to a fresh start.
  }
  return fromOldKeys();
}

// Settings saved by earlier versions of the page, one localStorage key each.
function fromOldKeys() {
  const get = (k) => {
    try {
      return JSON.parse(localStorage.getItem(k));
    } catch {
      return null;
    }
  };
  const t = 1; // older than any real change, so anything synced wins
  const d = emptySettings();
  const clientId = localStorage.getItem('bpm.clientId');
  if (clientId) d.clientId = { v: clientId, t };
  const last = get('bpm.last');
  if (last) d.last = { v: last, t };
  for (const s of get('bpm.saved') || []) d.saved[keyOf(s)] = { v: s, t };
  for (const [uri, bpm] of Object.entries(get('bpm.overrides') || {})) d.overrides[uri] = { v: bpm, t };
  (get('bpm.history') || []).forEach((uris, i) => d.history.push({ t: 1 + i, uris }));
  const clean = normalizeSettings(d);
  localStorage.setItem(KEY, JSON.stringify(clean));
  return clean;
}


// Every change goes through here: stamp it, keep it, tell sync.js.
function change(fn) {
  fn(Date.now());
  data = normalizeSettings(data);
  localStorage.setItem(KEY, JSON.stringify(data));
  listeners.forEach((l) => l('local'));
}

export const onChange = (fn) => listeners.add(fn);
export const getData = () => data;

// Called by sync.js with the merged copy from the server.
export function replaceWith(merged) {
  data = normalizeSettings(merged);
  localStorage.setItem(KEY, JSON.stringify(data));
  listeners.forEach((l) => l('remote'));
}

// Merges in settings from a file or an old address (anything older loses).
export function mergeIn(other) {
  data = mergeSettings(data, other);
  localStorage.setItem(KEY, JSON.stringify(data));
  listeners.forEach((l) => l('local'));
}

export const getClientId = () => data.clientId?.v || '';
export const setClientId = (id) => change((t) => (data.clientId = { v: id.trim() || null, t }));

export const getLast = () => data.last?.v || null;
export const setLast = (v) => change((t) => (data.last = { v, t }));

// Saved spreads, sorted by name.
export const savedList = () =>
  Object.values(data.saved)
    .map((x) => x.v)
    .filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name));
export const saveSetting = (s) => change((t) => (data.saved[keyOf(s)] = { v: s, t }));
export const deleteSetting = (s) => change((t) => (data.saved[keyOf(s)] = { v: null, t }));

// { uri: exact bpm }
export const overrides = () =>
  Object.fromEntries(Object.entries(data.overrides).filter(([, x]) => x.v != null).map(([k, x]) => [k, x.v]));
export const setOverride = (uri, bpm) => change((t) => (data.overrides[uri] = { v: bpm ?? null, t }));

// "My playlists": the person's own Spotify playlists, each with a BPM and style.
export const myPlaylists = () =>
  Object.values(data.playlists || {})
    .map((x) => x.v)
    .filter(Boolean)
    .sort((a, b) => a.cat.localeCompare(b.cat) || a.bpm - b.bpm || a.name.localeCompare(b.name));
export const setMyPlaylist = (p) => change((t) => (data.playlists[p.id] = { v: p, t }));
export const removeMyPlaylist = (id) => change((t) => (data.playlists[id] = { v: null, t }));

// Lists of song uris, oldest first.
export const history = () => data.history.map((h) => h.uris);
export const addHistory = (uris) => change((t) => data.history.push({ t, uris }));
