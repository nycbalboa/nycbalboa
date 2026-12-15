// Picks songs for a practice session from a spread of BPM ranges, then orders them.
// Pure functions (no browser APIs) so they can be tested with plain Node.

export function shuffle(list, rand = Math.random) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// songs: [{ uri, bpm, durationMs, ... }]
// rows: [{ min, max, weight }]. Weights are relative: 2 and 1 means two thirds and one third.
// max is inclusive; a "200" song fits 190–200 and 200–230.
// avoid: Set of uris to skip if there are enough other songs
// Returns { songs: [...picked, each with .row], shortRows: [row indexes that ran out] }
export function pickSongs(songs, rows, minutes, { avoid = new Set(), rand = Math.random } = {}) {
  const totalWeight = rows.reduce((s, r) => s + (Number(r.weight) || 0), 0) || 1;
  const used = new Set();
  const picked = [];
  const shortRows = [];

  rows.forEach((row, rowIndex) => {
    const targetMs = ((Number(row.weight) || 0) / totalWeight) * minutes * 60000;
    if (targetMs <= 0) return;
    const fits = songs.filter((s) => s.bpm >= row.min && s.bpm <= row.max && !used.has(s.uri));
    // Fresh songs first (shuffled), then recently used ones (shuffled) as a fallback.
    const fresh = shuffle(fits.filter((s) => !avoid.has(s.uri)), rand);
    const recent = shuffle(fits.filter((s) => avoid.has(s.uri)), rand);
    const pool = fresh.concat(recent);
    let ms = 0;
    for (const s of pool) {
      if (ms >= targetMs) break;
      // Don't overshoot by more than half a song.
      if (ms > 0 && ms + s.durationMs - targetMs > s.durationMs / 2) continue;
      picked.push({ ...s, row: rowIndex });
      used.add(s.uri);
      ms += s.durationMs;
    }
    if (ms < targetMs * 0.8) shortRows.push(rowIndex);
  });

  return { songs: picked, shortRows };
}

// order: 'mixed' | 'ramp' | 'wave' | 'waves2' | 'sections'
export function orderSongs(songs, order, rand = Math.random) {
  if (order === 'ramp') return songs.slice().sort((a, b) => a.bpm - b.bpm || rand() - 0.5);
  if (order === 'sections') {
    return songs.slice().sort((a, b) => a.row - b.row || rand() - 0.5);
  }
  if (order === 'wave') return mountain(songs, rand);
  if (order === 'waves2') {
    const mixed = shuffle(songs, rand);
    const half = Math.ceil(mixed.length / 2);
    return mountain(mixed.slice(0, half), rand).concat(mountain(mixed.slice(half), rand));
  }
  return spreadEvenly(songs, rand);
}

// Slow → fast → slow: sort by tempo, alternate songs onto the way up and the way down.
function mountain(songs, rand) {
  const sorted = songs.slice().sort((a, b) => a.bpm - b.bpm || rand() - 0.5);
  const up = [];
  const down = [];
  sorted.forEach((s, i) => (i % 2 === 0 ? up : down).push(s));
  return up.concat(down.reverse());
}

// Each range's songs land evenly across the session (no clumps of fast songs).
function spreadEvenly(songs, rand) {
  const byRow = new Map();
  for (const s of shuffle(songs, rand)) {
    if (!byRow.has(s.row)) byRow.set(s.row, []);
    byRow.get(s.row).push(s);
  }
  const keyed = [];
  for (const group of byRow.values()) {
    const offset = rand();
    group.forEach((s, i) => keyed.push({ s, key: (i + offset) / group.length }));
  }
  return keyed.sort((a, b) => a.key - b.key).map((k) => k.s);
}

export function formatDuration(ms) {
  const totalSec = Math.round(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}
