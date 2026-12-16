// The BPM song list: { updated, songs: [{ uri, name, artists, durationMs, bpm, cat }] }.
// normalizeLibrary checks a published copy before it's stored (and again when it's
// read), keeping only well-formed songs so a bad upload can't break anyone's page.

import { categories } from '../../data/bpm-playlists.js';

export const MAX_SONGS = 20000;
const CATS = new Set(categories.map((c) => c.key));
const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');

export function normalizeLibrary(input) {
  const songs = [];
  const seen = new Set();
  for (const s of Array.isArray(input?.songs) ? input.songs : []) {
    if (songs.length >= MAX_SONGS) break;
    if (!s || typeof s !== 'object') continue;
    const uri = text(s.uri, 100);
    const bpm = Number(s.bpm);
    const durationMs = Number(s.durationMs);
    if (!/^spotify:(track|episode|local):/.test(uri) || !CATS.has(s.cat)) continue;
    if (!(bpm >= 20 && bpm <= 400) || !(durationMs > 0 && durationMs < 4 * 3600 * 1000)) continue;
    const key = `${s.cat}|${uri}`;
    if (seen.has(key)) continue;
    seen.add(key);
    songs.push({ uri, name: text(s.name, 200), artists: text(s.artists, 200), durationMs: Math.round(durationMs), bpm: Math.round(bpm * 10) / 10, cat: s.cat });
  }
  const updated = Number(input?.updated);
  return { updated: updated > 0 ? updated : Date.now(), songs };
}
