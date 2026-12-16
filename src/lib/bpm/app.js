import { categories, presets } from '../../data/bpm-playlists.js';
import { pickSongs, orderSongs, formatDuration } from './build.js';
import * as spotify from './spotify.js';
import * as settings from './settings.js';
import * as sync from './sync.js';
import { cleanSetting } from './merge.js';

const $ = (sel) => document.querySelector(sel);
const store = {
  get(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v == null ? fallback : JSON.parse(v);
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  },
};

// Settings moved over from the page's old home (shawnhershey.com/bpm), which sends
// them in the #move= part of the address (never sent to any server).
(function takeMovedSettings() {
  if (!location.hash.startsWith('#move=')) return;
  try {
    const b64 = location.hash.slice(6).replace(/-/g, '+').replace(/_/g, '/');
    settings.mergeIn(fromOldFormat(JSON.parse(decodeURIComponent(escape(atob(b64))))));
  } catch {
    // A garbled address just means nothing is moved.
  }
  history.replaceState(null, '', location.pathname + location.search);
})();

// Settings in the older, un-stamped format ({ clientId, saved: [], overrides: {},
// history: [[uris]], last }) → the synced format, marked as older than any real change.
function fromOldFormat(d) {
  const t = 1;
  const out = { v: 1, saved: {}, overrides: {}, history: [] };
  if (d.clientId) out.clientId = { v: d.clientId, t };
  if (d.last) out.last = { v: d.last, t };
  for (const s of d.saved || []) out.saved[`${s.cat}|${s.name}`] = { v: s, t };
  for (const [uri, bpm] of Object.entries(d.overrides || {})) out.overrides[uri] = { v: bpm, t };
  (d.history || []).forEach((uris, i) => out.history.push({ t: 1 + i, uris }));
  return out;
}

const demo = new URLSearchParams(location.search).has('demo');
const LIB = demo ? 'bpm.demoLibrary' : 'bpm.library';

let library = store.get(LIB, null); // { updated, songs: [{ uri, name, artists, durationMs, bpm, cat }], source? }
let canPublish = false; // signed in with an email allowed to publish the song list
// Songs read from the person's own playlists ("My playlists"), by playlist id. Their
// BPM and style come from the playlist's entry in settings, so editing them needs no re-read.
const MYLIB = demo ? 'bpm.demoMyLibrary' : 'bpm.myLibrary';
let myLibrary = store.get(MYLIB, { byPlaylist: {} }); // { byPlaylist: { id: { updated, songs: [{ uri, name, artists, durationMs }] } } }
let source = store.get('bpm.source', 'both'); // both | shared | mine
let overrides = settings.overrides(); // uri -> exact bpm (refreshed when settings change)
let result = null; // { songs, rows, cat }

// ---------- helpers ----------
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
function status(el, msg, kind = '') {
  el.textContent = msg;
  el.className = `status ${kind}`;
}
const bpmOf = (song) => overrides[song.uri] ?? song.bpm;
// Every song the builder can use, with its playlist BPM (before exact BPMs) and style.
function allSongs() {
  const mine = settings.myPlaylists().flatMap((p) => (myLibrary.byPlaylist[p.id]?.songs || []).map((s) => ({ ...s, bpm: p.bpm, cat: p.cat })));
  const shared = library?.songs || [];
  if (!mine.length) return shared;
  if (source === 'mine') return mine;
  if (source === 'shared') return shared;
  const seen = new Set();
  return [...mine, ...shared].filter((s) => !seen.has(`${s.cat}|${s.uri}`) && seen.add(`${s.cat}|${s.uri}`));
}
function songsIn(cat) {
  return allSongs()
    .filter((s) => s.cat === cat)
    .map((s) => ({ ...s, base: s.bpm, bpm: bpmOf(s) }));
}
const hasSongs = () => allSongs().length > 0;

// ---------- setup / sign-in ----------
function renderSetup() {
  $('#redirect-uri').textContent = spotify.redirectUri();
  $('#client-id').value = spotify.getClientId();
  const hasId = !!spotify.getClientId();
  const signedIn = spotify.isSignedIn();
  $('#setup').hidden = demo || (hasId && signedIn);
  $('#account').hidden = demo || !signedIn;
  $('#demo-note').hidden = !demo;
  $('#connect').disabled = !hasId;
}

$('#save-client-id').addEventListener('click', () => {
  spotify.setClientId($('#client-id').value);
  renderSetup();
});
$('#connect').addEventListener('click', () => spotify.signIn());
$('#sign-out').addEventListener('click', () => {
  spotify.signOut();
  renderSetup();
});
$('#copy-redirect').addEventListener('click', async () => {
  await navigator.clipboard.writeText(spotify.redirectUri());
  $('#copy-redirect').textContent = 'Copied';
});

// ---------- library ----------
function renderLibrary() {
  const el = $('#library-summary');
  if (!library?.songs?.length) {
    el.innerHTML = demo
      ? 'No sample songs yet.'
      : 'No songs yet. Press <b>Update from Spotify</b> to read your BPM playlists.';
  } else {
    const counts = categories
      .map((c) => `${c.name}: <b>${library.songs.filter((s) => s.cat === c.key).length}</b>`)
      .join(' · ');
    const when = new Date(library.updated).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
    const from = library.source === 'published' ? 'From the shared song list, updated' : 'Updated';
    el.innerHTML = `${counts}<br><span class="muted">${from} ${esc(when)}</span>`;
  }
  $('#build').disabled = !hasSongs();
  // Others use the shared list; reading the BPM playlists themselves is for whoever shares it.
  $('#update-library').hidden = !demo && library?.source === 'published' && !canPublish;
  $('#publish-library').hidden = demo || !canPublish || !library?.songs?.length;
  updateRowInfo();
}

$('#update-library').addEventListener('click', async () => {
  const st = $('#library-status');
  if (demo) {
    library = makeDemoLibrary();
    store.set(LIB, library);
    renderLibrary();
    return;
  }
  if (!spotify.isSignedIn()) return status(st, 'Connect to Spotify first.', 'error');
  const btn = $('#update-library');
  btn.disabled = true;
  const songs = [];
  const problems = [];
  const all = categories.flatMap((c) => c.playlists.map((p) => ({ ...p, cat: c.key, catName: c.name })));
  try {
    for (const [i, p] of all.entries()) {
      status(st, `Reading ${p.catName} ${p.bpm} (${i + 1} of ${all.length})…`);
      try {
        const tracks = await spotify.playlistTracks(p.id);
        for (const t of tracks) {
          // A song in two playlists of the same style keeps the first BPM.
          if (!songs.some((s) => s.uri === t.uri && s.cat === p.cat)) songs.push({ ...t, bpm: p.bpm, cat: p.cat });
        }
      } catch (e) {
        problems.push(`${p.catName} ${p.bpm}: ${e.message}`);
      }
    }
    library = { updated: Date.now(), songs };
    store.set(LIB, library);
    renderLibrary();
    status(
      st,
      problems.length ? `Done, but ${problems.length} playlist(s) couldn't be read:\n${problems.join('\n')}` : `Done: ${songs.length} songs.`,
      problems.length ? 'error' : 'ok',
    );
    // A complete read goes straight to the shared song list (a partial one waits for the button).
    if (canPublish && !problems.length && songs.length) await publishLibrary();
  } catch (e) {
    status(st, e.message, 'error');
  } finally {
    btn.disabled = false;
  }
});

// ---------- shared song list (/api/bpm/library) ----------
// Everyone's page loads the published list, so people whose Spotify can't read the
// BPM playlists still get the songs. Whoever may publish keeps their own copy (it
// has their latest exact BPMs) unless this device has no songs yet.
async function loadPublished() {
  try {
    const since = library?.source === 'published' ? library.updated : 0;
    const res = await fetch(`/api/bpm/library?since=${since}`, { credentials: 'same-origin' });
    if (!res.ok) return;
    const r = await res.json();
    canPublish = !!r.canPublish;
    const pub = r.library;
    if (pub?.songs?.length) {
      const adopt = !library?.songs?.length || library.source === 'published' || (!canPublish && pub.updated > (library.updated || 0));
      if (adopt) {
        library = { ...pub, source: 'published' };
        store.set(LIB, library);
      }
    }
  } catch {
    // Offline or not set up: keep whatever this device has.
  }
  renderLibrary();
}

async function publishLibrary() {
  const st = $('#library-status');
  const btn = $('#publish-library');
  btn.disabled = true;
  try {
    // The shared list carries your exact BPMs.
    const songs = library.songs.map((s) => ({ ...s, bpm: bpmOf(s) }));
    const res = await fetch('/api/bpm/library', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ updated: Date.now(), songs }),
    });
    if (!res.ok) throw new Error(`Sharing the song list failed (${res.status}).`);
    const r = await res.json();
    const extra = st.textContent && st.className.includes('ok') ? `${st.textContent} ` : '';
    status(st, `${extra}Shared ${r.count} songs: everyone's page now uses this list.`, 'ok');
  } catch (e) {
    status(st, e.message, 'error');
  } finally {
    btn.disabled = false;
  }
}
$('#publish-library').addEventListener('click', publishLibrary);

$('#export-library').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify({ library, settings: settings.getData() }, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'bpm-library.json';
  a.click();
});
$('#import-library').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!data.library?.songs) throw new Error('That file is not a BPM library.');
    library = { updated: data.library.updated, songs: data.library.songs };
    store.set(LIB, library);
    // Files from before syncing have overrides and saved at the top level.
    settings.mergeIn(data.settings || fromOldFormat(data));
    renderLibrary();
    status($('#library-status'), `Loaded ${library.songs.length} songs.`, 'ok');
  } catch (err) {
    status($('#library-status'), err.message, 'error');
  }
});

// ---------- builder ----------
const catSelect = $('#cat');
categories.forEach((c) => catSelect.add(new Option(c.name, c.key)));

// Saved settings ({ name, cat, minutes, order, rows }) live in settings.js, which
// syncs them. The dropdown lists them first ("s:" + name), then the built-in presets ("p" + index).

function fillPresets(selectKey) {
  const sel = $('#preset');
  sel.innerHTML = '';
  const mine = settings.savedList().filter((p) => p.cat === catSelect.value);
  if (mine.length) {
    const g = document.createElement('optgroup');
    g.label = 'My settings';
    mine.forEach((p) => g.appendChild(new Option(p.name, `s:${p.name}`)));
    sel.appendChild(g);
  }
  const g = document.createElement('optgroup');
  g.label = 'Built-in';
  (presets[catSelect.value] || []).forEach((p, i) => g.appendChild(new Option(p.name, `p${i}`)));
  sel.appendChild(g);
  if (selectKey && [...sel.options].some((o) => o.value === selectKey)) sel.value = selectKey;
  applyPreset();
}
function currentPreset() {
  const v = $('#preset').value || '';
  if (v.startsWith('s:')) return settings.savedList().find((p) => p.cat === catSelect.value && p.name === v.slice(2));
  return (presets[catSelect.value] || [])[Number(v.slice(1))];
}
function applyPreset() {
  const p = currentPreset();
  $('#delete-settings').hidden = ($('#preset').value || '')[0] !== 's';
  if (!p) return;
  $('#order').value = p.order;
  if (p.minutes) $('#minutes').value = p.minutes;
  renderRows(p.rows.map((r) => ({ ...r })));
}
function currentSettings() {
  return {
    cat: catSelect.value,
    minutes: Number($('#minutes').value) || 60,
    order: $('#order').value,
    rows: readRows(),
  };
}

$('#save-settings').addEventListener('click', () => {
  const p = currentPreset();
  const isSaved = ($('#preset').value || '')[0] === 's';
  const name = prompt('Name these settings (same name replaces the old one):', isSaved ? p.name : '');
  if (!name?.trim()) return;
  const entry = { name: name.trim(), ...currentSettings() };
  settings.saveSetting(entry);
  fillPresets(`s:${entry.name}`);
  status($('#settings-status'), `Saved "${entry.name}".`, 'ok');
});
// ---------- my playlists ----------
function playlistIdFrom(text) {
  const m = String(text).match(/playlist[/:]([A-Za-z0-9]{10,40})/) || String(text).trim().match(/^([A-Za-z0-9]{22})$/);
  return m ? m[1] : null;
}
function guessFromName(name) {
  const n = (name.match(/\b(\d{2,3})\b/) || [])[1];
  const bpm = n && Number(n) >= 40 && Number(n) <= 400 ? Number(n) : null;
  const cat = /shuffle/i.test(name) ? 'shuffle' : /blues|ballroom/i.test(name) ? 'ballroomin' : 'swing';
  return { bpm, cat };
}
function renderMyPlaylists() {
  const list = settings.myPlaylists();
  const box = $('#my-playlists');
  box.innerHTML = '';
  for (const p of list) {
    const got = myLibrary.byPlaylist[p.id];
    const row = document.createElement('div');
    row.className = 'pl-row';
    row.innerHTML = `
      <span class="pl-name">${esc(p.name)} <span class="muted">${got ? `${got.songs.length} songs` : 'not read yet'}</span></span>
      <label class="pl-bpm-wrap"><input type="number" class="pl-bpm" min="20" max="400" inputmode="numeric" value="${p.bpm}" aria-label="BPM"> BPM</label>
      <select class="pl-cat" aria-label="Style">${categories.map((c) => `<option value="${c.key}"${c.key === p.cat ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
      <button type="button" class="link pl-remove">Remove</button>`;
    row.querySelector('.pl-bpm').addEventListener('change', (e) => {
      const bpm = Math.round(Number(e.target.value));
      if (bpm >= 20 && bpm <= 400) settings.setMyPlaylist({ ...p, bpm });
    });
    row.querySelector('.pl-cat').addEventListener('change', (e) => settings.setMyPlaylist({ ...p, cat: e.target.value }));
    row.querySelector('.pl-remove').addEventListener('click', () => {
      settings.removeMyPlaylist(p.id);
      delete myLibrary.byPlaylist[p.id];
      store.set(MYLIB, myLibrary);
    });
    box.appendChild(row);
  }
  $('#my-pl-read').hidden = !list.length;
  $('#source-wrap').hidden = !list.length;
  $('#source').value = source;
  const unread = list.filter((p) => !myLibrary.byPlaylist[p.id]).length;
  if (unread && !$('#my-pl-status').textContent) {
    status($('#my-pl-status'), `${unread} playlist(s) not read on this device yet: press "Read my playlists".`);
  }
}
async function readPlaylist(p) {
  const songs = demo ? fakeSongsFor(p) : await spotify.playlistTracks(p.id);
  myLibrary.byPlaylist[p.id] = { updated: Date.now(), songs };
  store.set(MYLIB, myLibrary);
  return songs.length;
}
function fakeSongsFor(p) {
  return Array.from({ length: 8 }, (_, i) => ({ uri: `spotify:track:${p.id}${i}`, name: `${p.name} song ${i + 1}`, artists: 'Sample Band', durationMs: 150000 + i * 9000 }));
}
$('#my-pl-add').addEventListener('click', async () => {
  const st = $('#my-pl-status');
  const id = playlistIdFrom($('#my-pl-link').value);
  if (!id) return status(st, 'Paste a Spotify playlist link (Share → Copy link to playlist in Spotify).', 'error');
  if (!demo && !spotify.isSignedIn()) return status(st, 'Connect to Spotify first (above).', 'error');
  const btn = $('#my-pl-add');
  btn.disabled = true;
  try {
    status(st, 'Reading the playlist…');
    const name = demo ? `Sample playlist ${id.slice(0, 4)}` : await spotify.playlistName(id);
    const guess = guessFromName(name || '');
    const p = { id, name: name || 'Playlist', bpm: guess.bpm || 160, cat: guess.cat };
    const n = await readPlaylist(p);
    settings.setMyPlaylist(p);
    $('#my-pl-link').value = '';
    status(st, guess.bpm ? `Added "${p.name}": ${n} songs at ${p.bpm} BPM.` : `Added "${p.name}" (${n} songs). Set its BPM below.`, 'ok');
  } catch (e) {
    const blocked = e instanceof spotify.ApiError && (e.status === 403 || e.status === 404);
    status(st, blocked ? "Spotify won't let your connection read that playlist. Add playlists you made yourself (Spotify may block other people's)." : `Couldn't read that playlist: ${e.message}`, 'error');
  } finally {
    btn.disabled = false;
  }
});
$('#my-pl-read').addEventListener('click', async () => {
  const st = $('#my-pl-status');
  if (!demo && !spotify.isSignedIn()) return status(st, 'Connect to Spotify first (above).', 'error');
  const list = settings.myPlaylists();
  const problems = [];
  let total = 0;
  for (const [i, p] of list.entries()) {
    status(st, `Reading ${p.name} (${i + 1} of ${list.length})…`);
    try {
      total += await readPlaylist(p);
    } catch (e) {
      problems.push(`${p.name}: ${e.message}`);
    }
  }
  renderMyPlaylists();
  renderLibrary();
  status(st, problems.length ? `Read ${total} songs, but ${problems.length} playlist(s) couldn't be read:\n${problems.join('\n')}` : `Read ${total} songs.`, problems.length ? 'error' : 'ok');
});
$('#source').addEventListener('change', (e) => {
  source = e.target.value;
  store.set('bpm.source', source);
  renderLibrary();
});

// ---------- share links ----------
// A shared setting travels inside the link itself (#share=…), so nothing is stored
// on the site and only people who get the link see it.
function encodeShare(s) {
  const compact = { n: s.name, c: s.cat, m: s.minutes, o: s.order, r: s.rows.map((r) => [r.min, r.max, r.weight]) };
  const bytes = new TextEncoder().encode(JSON.stringify(compact));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function decodeShare(code) {
  const bin = atob(code.replace(/-/g, '+').replace(/_/g, '/'));
  const c = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0))));
  const s = cleanSetting({ name: c.n, cat: c.c, minutes: c.m, order: c.o, rows: (c.r || []).map(([min, max, weight]) => ({ min, max, weight })) });
  if (!s?.name || !categories.some((k) => k.key === s.cat) || !s.rows.length) throw new Error('bad share');
  if (![...$('#order').options].some((o) => o.value === s.order)) s.order = 'mixed';
  return s;
}
$('#share-settings').addEventListener('click', async () => {
  const p = currentPreset();
  const name = prompt('Name for the shared settings:', p?.name || '');
  if (!name?.trim()) return;
  const url = `${location.origin}/bpm/#share=${encodeShare({ name: name.trim(), ...currentSettings() })}`;
  const st = $('#settings-status');
  try {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      await navigator.share({ title: `${name.trim()}: practice music settings`, url });
      status(st, 'Shared.', 'ok');
    } else {
      await navigator.clipboard.writeText(url);
      status(st, `Link copied. Anyone who opens it can try or save "${name.trim()}".`, 'ok');
    }
  } catch (e) {
    if (e?.name === 'AbortError') return; // closed the share menu
    prompt('Copy this link:', url);
  }
});

let shared = null; // a setting that arrived in a #share= link
function takeSharedLink() {
  if (!location.hash.startsWith('#share=')) return;
  shared = null;
  $('#shared').hidden = true;
  try {
    shared = decodeShare(location.hash.slice(7));
  } catch {
    status($('#settings-status'), "That share link didn't work. Ask for a new one.", 'error');
  }
  history.replaceState(null, '', location.pathname + location.search);
  if (!shared) return;
  const style = categories.find((c) => c.key === shared.cat).name;
  $('#shared-text').innerHTML = `<b>${esc(shared.name)}</b> was shared with you <span class="muted">(${esc(style)}, ${shared.minutes} min, ${shared.rows.length} tempo ranges)</span>`;
  $('#shared').hidden = false;
}
function showShared() {
  catSelect.value = shared.cat;
  fillPresets();
  $('#minutes').value = shared.minutes;
  $('#order').value = shared.order;
  renderRows(shared.rows.map((r) => ({ ...r })));
  $('#shared').hidden = true;
  $('#build').scrollIntoView({ behavior: 'smooth', block: 'center' });
}
window.addEventListener('hashchange', takeSharedLink); // a link opened while the page is already open
$('#shared-try').addEventListener('click', showShared);
$('#shared-save').addEventListener('click', () => {
  const same = (a) => JSON.stringify([a.minutes, a.order, a.rows]) === JSON.stringify([shared.minutes, shared.order, shared.rows]);
  const mine = settings.savedList().filter((p) => p.cat === shared.cat);
  let name = shared.name;
  const existing = mine.find((p) => p.name === name);
  if (existing && !same(existing)) {
    let i = 2;
    while (mine.some((p) => p.name === `${shared.name} (${i})`)) i++;
    name = `${shared.name} (${i})`;
  }
  if (!existing || !same(existing)) settings.saveSetting({ ...shared, name });
  catSelect.value = shared.cat;
  fillPresets(`s:${name}`);
  $('#shared').hidden = true;
  status($('#settings-status'), `Saved "${name}" to your settings.`, 'ok');
  $('#build').scrollIntoView({ behavior: 'smooth', block: 'center' });
});
$('#shared-dismiss').addEventListener('click', () => ($('#shared').hidden = true));

$('#delete-settings').addEventListener('click', () => {
  const p = currentPreset();
  if (!p || !confirm(`Delete "${p.name}"?`)) return;
  settings.deleteSetting(p);
  fillPresets();
  status($('#settings-status'), `Deleted "${p.name}".`, 'ok');
});

function renderRows(rows) {
  const box = $('#rows');
  box.innerHTML = '';
  rows.forEach((r) => box.appendChild(rowEl(r)));
  updateRowInfo();
}
function rowEl(r) {
  const div = document.createElement('div');
  div.className = 'row';
  div.innerHTML = `
    <input type="number" class="min" inputmode="numeric" step="10" value="${r.min}" aria-label="Lowest BPM">
    <span>–</span>
    <input type="number" class="max" inputmode="numeric" step="10" value="${r.max}" aria-label="Highest BPM">
    <span class="unit">BPM</span>
    <input type="number" class="weight" inputmode="numeric" step="1" min="0" value="${r.weight}" aria-label="Weight">
    <span class="share"></span>
    <button type="button" class="remove link" aria-label="Remove this range">✕</button>
    <span class="avail muted"></span>`;
  div.querySelector('.remove').addEventListener('click', () => {
    div.remove();
    updateRowInfo();
  });
  div.addEventListener('input', updateRowInfo);
  return div;
}
function readRows() {
  return [...document.querySelectorAll('#rows .row')].map((d) => ({
    min: Number(d.querySelector('.min').value) || 0,
    max: Number(d.querySelector('.max').value) || 0,
    weight: Math.max(0, Number(d.querySelector('.weight').value) || 0),
  }));
}
// Each range's share of the session, worked out from the weights.
function shares(rows) {
  const total = rows.reduce((t, r) => t + r.weight, 0);
  return rows.map((r) => (total ? (r.weight / total) * 100 : 0));
}
// Shows each range's share, its minutes in the session, and how much music it has.
function updateRowInfo() {
  const songs = songsIn(catSelect.value);
  const rows = readRows();
  const pcts = shares(rows);
  const minutes = Number($('#minutes').value) || 0;
  document.querySelectorAll('#rows .row').forEach((d, i) => {
    const r = rows[i];
    d.querySelector('.share').textContent = `${Math.round(pcts[i])}%`;
    const fit = songs.filter((s) => s.bpm >= r.min && s.bpm <= r.max);
    const have = Math.round(fit.reduce((t, s) => t + s.durationMs, 0) / 60000);
    const parts = [`about ${Math.round((pcts[i] / 100) * minutes)} min`];
    if (hasSongs()) parts.push(`${fit.length} songs (${have} min) to choose from`);
    d.querySelector('.avail').textContent = parts.join(' · ');
  });
}

catSelect.addEventListener('change', fillPresets);
$('#preset').addEventListener('change', applyPreset);
$('#add-row').addEventListener('click', () => {
  const rows = readRows();
  const last = rows[rows.length - 1];
  $('#rows').appendChild(rowEl(last ? { min: last.max + 10, max: last.max + 30, weight: 1 } : { min: 180, max: 220, weight: 1 }));
  updateRowInfo();
});

$('#build').addEventListener('click', build);
function build() {
  const cat = catSelect.value;
  const rows = readRows().filter((r) => r.weight > 0);
  const minutes = Number($('#minutes').value) || 60;
  const avoid = new Set();
  const skipN = $('#skip-recent').checked ? Number($('#skip-count').value) || 0 : 0;
  if (skipN) settings.history().slice(-skipN).forEach((h) => h.forEach((u) => avoid.add(u)));
  const { songs, shortRows } = pickSongs(songsIn(cat), rows, minutes, { avoid });
  result = { cat, rows, songs: orderSongs(songs, $('#order').value) };
  settings.setLast({ ...currentSettings(), preset: $('#preset').value });
  const short = shortRows.map((i) => `${rows[i].min}–${rows[i].max}`);
  status(
    $('#build-status'),
    short.length ? `Not enough songs at ${short.join(', ')} BPM to fill their share, so the session is shorter.` : '',
    short.length ? 'error' : '',
  );
  const d = new Date();
  $('#playlist-name').value = `${categories.find((c) => c.key === cat).name.split(' ')[0]} practice ${d.toLocaleDateString([], { month: 'short', day: 'numeric' })}`;
  renderResult();
}

function renderResult() {
  const box = $('#result');
  box.hidden = !result;
  if (!result) return;
  const { songs } = result;
  const total = songs.reduce((t, s) => t + s.durationMs, 0);
  $('#result-summary').textContent = `${songs.length} songs · ${formatDuration(total)}`;
  drawChart(songs);
  $('#song-list').innerHTML = songs
    .map(
      (s, i) => `<li>
        <button type="button" class="bpm" data-i="${i}" title="Set exact BPM">${s.bpm}</button>
        <span class="title"><b>${esc(s.name)}</b><br><span class="muted">${esc(s.artists)} · ${formatDuration(s.durationMs)}</span></span>
        <span class="actions">
          <button type="button" class="link swap" data-i="${i}" title="Swap for another song at this tempo">Swap</button>
          <button type="button" class="link drop" data-i="${i}" aria-label="Remove">✕</button>
        </span>
      </li>`,
    )
    .join('');
  $('#save-status').textContent = '';
}

// Small bar chart: one bar per song, in play order, height = BPM.
function drawChart(songs) {
  const svg = $('#chart');
  if (!songs.length) return (svg.innerHTML = '');
  const W = 600;
  const H = 120;
  const max = Math.max(...songs.map((s) => s.bpm), 100);
  const lo = Math.max(0, Math.min(...songs.map((s) => s.bpm)) - 30);
  const bw = W / songs.length;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const bars = songs
    .map((s, i) => {
      const h = ((s.bpm - lo) / (max - lo)) * H;
      return `<rect x="${i * bw + 1}" y="${H - h}" width="${Math.max(bw - 2, 1)}" height="${h}" rx="1"><title>${s.bpm} BPM · ${esc(s.name)}</title></rect>`;
    })
    .join('');
  svg.innerHTML = bars;
  $('#chart-range').textContent = `Tempo of each song in play order (${Math.min(...songs.map((s) => s.bpm))}–${max} BPM)`;
}

$('#song-list').addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (!btn || !result) return;
  const i = Number(btn.dataset.i);
  const song = result.songs[i];
  if (btn.classList.contains('drop')) {
    result.songs.splice(i, 1);
  } else if (btn.classList.contains('swap')) {
    const row = result.rows[song.row];
    const inUse = new Set(result.songs.map((s) => s.uri));
    const options = songsIn(result.cat).filter((s) => s.bpm >= row.min && s.bpm <= row.max && !inUse.has(s.uri));
    if (!options.length) return alert('No other songs in that tempo range.');
    result.songs[i] = { ...options[Math.floor(Math.random() * options.length)], row: song.row };
  } else if (btn.classList.contains('bpm')) {
    const v = prompt(`Exact BPM for "${song.name}"?\n(Saved for next time. Leave blank to go back to the playlist's ${song.base ?? song.bpm}.)`, song.bpm);
    if (v === null) return;
    if (v.trim() === '') settings.setOverride(song.uri, null);
    else if (Number(v) > 0) settings.setOverride(song.uri, Math.round(Number(v)));
    overrides = settings.overrides();
    song.bpm = bpmOf(song);
    updateRowInfo();
  }
  renderResult();
});

const PRACTICE_MARKER = '[bpm-practice]';
$('#new-playlist').addEventListener('change', () => {
  $('#save').textContent = $('#new-playlist').checked ? 'Save as a new playlist' : 'Put in my practice playlist';
});
$('#save').addEventListener('click', async () => {
  const st = $('#save-status');
  if (!result?.songs.length) return;
  if (demo) return status(st, 'Sample mode: connect Spotify (open this page without ?demo) to save real playlists.', 'error');
  const btn = $('#save');
  btn.disabled = true;
  status(st, 'Saving to Spotify…');
  try {
    const pcts = shares(result.rows);
    const rows = result.rows.map((r, i) => `${r.min}-${r.max} ${Math.round(pcts[i])}%`).join(', ');
    const name = $('#playlist-name').value || 'Practice';
    const uris = result.songs.map((s) => s.uri);
    let url;
    if ($('#new-playlist').checked) {
      // A keeper: its own playlist, never reused.
      ({ url } = await spotify.createPlaylist(name, `Made with nycbalboa.com/bpm · ${rows}`, uris));
    } else {
      // The practice playlist: one per Spotify account, refilled each time. The marker in
      // its description lets any phone or computer find it again. It's looked up in the
      // library each time, so if you remove it in Spotify, a fresh one is made.
      const description = `Made with nycbalboa.com/bpm · ${rows} · ${PRACTICE_MARKER}`;
      const id = await spotify.findMyPlaylist(PRACTICE_MARKER);
      if (id) url = await spotify.replacePlaylist(id, name, description, uris);
      if (!url) ({ url } = await spotify.createPlaylist(name, description, uris));
    }
    settings.addHistory(result.songs.map((s) => s.uri));
    st.className = 'status ok';
    st.innerHTML = `${$('#new-playlist').checked ? 'Saved as a new playlist' : 'Your practice playlist now has these songs'}. <a href="${esc(url)}" target="_blank" rel="noopener">Open in Spotify</a>`;
  } catch (e) {
    status(st, e.message, 'error');
  } finally {
    btn.disabled = false;
  }
});

// ---------- sample data (?demo) ----------
function makeDemoLibrary() {
  const words = ['Swing', 'Blues', 'Rhythm', 'Moonlight', 'Harlem', 'Stomp', 'Jump', 'Sweet', 'Hot', 'Lady', 'Shuffle', 'Boogie', 'Ballroom', 'Midnight', 'Riff'];
  const bands = ['The Sample Orchestra', 'Demo Hot Five', 'Test Pattern Swingtet', 'Placeholder Big Band'];
  const songs = [];
  let n = 0;
  for (const c of categories) {
    for (const p of c.playlists) {
      const count = 8 + ((p.bpm * 7) % 9);
      for (let i = 0; i < count; i++) {
        n++;
        songs.push({
          uri: `demo:${n}`,
          name: `${words[n % words.length]} ${words[(n * 7) % words.length]} No. ${n}`,
          artists: bands[n % bands.length],
          durationMs: (150 + ((n * 37) % 120)) * 1000,
          bpm: p.bpm,
          cat: c.key,
        });
      }
    }
  }
  return { updated: Date.now(), songs };
}

// Opens with the settings used for the last playlist built on this device.
function restoreLast() {
  const last = settings.getLast();
  if (!last || !categories.some((c) => c.key === last.cat)) return fillPresets();
  catSelect.value = last.cat;
  fillPresets(last.preset);
  $('#minutes').value = last.minutes;
  $('#order').value = last.order;
  renderRows(last.rows);
}

// ---------- syncing between devices ----------
function renderSync({ status: st, email, message }) {
  const box = $('#sync');
  box.hidden = demo || st === 'checking' || st === 'unavailable';
  const text = {
    'signed-out': 'Your saved settings, exact BPMs and Spotify Client ID are kept on this device only. Sign in to have them on all your devices.',
    on: `Your settings are kept in step on every device where you sign in as <b>${esc(email)}</b>.`,
    error: `Couldn't sync your settings just now. They're safe on this device. (${esc(message)})`,
  }[st];
  $('#sync-text').innerHTML = text || '';
  $('#sync-signin').hidden = st !== 'signed-out';
  $('#sync-signin').href = sync.signInUrl();
  $('#sync-signed-in').hidden = st !== 'on' && st !== 'error';
  $('#sync-signout').href = sync.signOutUrl();
  if (message && st === 'on') status($('#sync-status'), message, 'ok');
}
$('#sync-forget').addEventListener('click', async () => {
  if (!confirm('Remove your saved BPM settings from nycbalboa.com? This device keeps its own copy.')) return;
  try {
    await sync.forget();
  } catch (e) {
    status($('#sync-status'), e.message, 'error');
  }
});

// Settings changed on another device (or merged in): redraw what shows them.
settings.onChange((from) => {
  overrides = settings.overrides();
  renderMyPlaylists();
  renderLibrary();
  if (from !== 'remote') return;
  renderSetup();
  const keep = $('#preset').value;
  const rows = readRows();
  fillPresets(keep);
  if (!keep.startsWith('s:')) renderRows(rows); // don't undo edits to a built-in starting point
  updateRowInfo();
});

// ---------- start ----------
(async () => {
  const err = await spotify.handleRedirect();
  if (err) status($('#setup-status'), err, 'error');
  if (new URLSearchParams(location.search).get('problem') === 'signin') {
    status($('#sync-status'), "Google sign-in didn't finish. Please try again.", 'error');
    history.replaceState(null, '', location.pathname);
  }
  if (!demo) sync.start(renderSync);
  renderSetup();
  renderMyPlaylists();
  renderLibrary();
  if (!demo) loadPublished();
  restoreLast();
  takeSharedLink();
  if (demo && !library) $('#update-library').click();
})();
