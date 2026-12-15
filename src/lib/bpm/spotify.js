// Minimal Spotify Web API client for the browser: sign-in with PKCE (no server,
// no secret), read playlists, create a playlist. Tokens stay in this browser.

const AUTH_URL = 'https://accounts.spotify.com/authorize';
const TOKEN_URL = 'https://accounts.spotify.com/api/token';
const API = 'https://api.spotify.com/v1';
const SCOPES = [
  'playlist-read-private',
  'playlist-read-collaborative',
  'playlist-modify-private',
  'playlist-modify-public',
].join(' ');

const K = {
  clientId: 'bpm.clientId',
  verifier: 'bpm.pkceVerifier',
  state: 'bpm.pkceState',
  token: 'bpm.token',
};

export const redirectUri = () => `${location.origin}/bpm/`;
export const getClientId = () => localStorage.getItem(K.clientId) || '';
export const setClientId = (id) => localStorage.setItem(K.clientId, id.trim());

function randomString(bytes = 48) {
  const a = crypto.getRandomValues(new Uint8Array(bytes));
  return base64url(a);
}
function base64url(bytes) {
  let s = '';
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function signIn() {
  const verifier = randomString(64);
  const state = randomString(16);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  localStorage.setItem(K.verifier, verifier);
  localStorage.setItem(K.state, state);
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: getClientId(),
    scope: SCOPES,
    redirect_uri: redirectUri(),
    code_challenge_method: 'S256',
    code_challenge: base64url(new Uint8Array(digest)),
    state,
  });
  location.assign(`${AUTH_URL}?${params}`);
}

export function signOut() {
  localStorage.removeItem(K.token);
}

function saveToken(t, oldRefresh) {
  const token = {
    access: t.access_token,
    refresh: t.refresh_token || oldRefresh,
    expires: Date.now() + (t.expires_in - 60) * 1000,
  };
  localStorage.setItem(K.token, JSON.stringify(token));
  return token;
}
function loadToken() {
  try {
    return JSON.parse(localStorage.getItem(K.token));
  } catch {
    return null;
  }
}
export const isSignedIn = () => !!loadToken();

// Call on page load. Finishes a sign-in if Spotify just sent us back here.
// Returns an error message, or null.
export async function handleRedirect() {
  const url = new URL(location.href);
  const code = url.searchParams.get('code');
  const error = url.searchParams.get('error');
  if (!code && !error) return null;
  const state = url.searchParams.get('state');
  history.replaceState(null, '', url.pathname);
  if (error) return `Spotify sign-in didn't finish (${error}).`;
  if (state !== localStorage.getItem(K.state)) return 'Sign-in check failed. Please try again.';
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri(),
      client_id: getClientId(),
      code_verifier: localStorage.getItem(K.verifier) || '',
    }),
  });
  if (!res.ok) return `Spotify sign-in failed (${res.status}). ${await res.text()}`;
  saveToken(await res.json());
  localStorage.removeItem(K.verifier);
  localStorage.removeItem(K.state);
  return null;
}

async function refresh(token) {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: token.refresh,
      client_id: getClientId(),
    }),
  });
  if (!res.ok) {
    signOut();
    throw new Error('Your Spotify sign-in expired. Please connect again.');
  }
  return saveToken(await res.json(), token.refresh);
}

export class ApiError extends Error {
  constructor(status, body) {
    super(`Spotify said ${status}: ${body}`);
    this.status = status;
  }
}

export async function api(path, { method = 'GET', body } = {}, retried = false) {
  let token = loadToken();
  if (!token) throw new Error('Not connected to Spotify.');
  if (Date.now() > token.expires) token = await refresh(token);
  const res = await fetch(path.startsWith('http') ? path : API + path, {
    method,
    headers: {
      Authorization: `Bearer ${token.access}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401 && !retried) {
    await refresh(token);
    return api(path, { method, body }, true);
  }
  if (res.status === 429 && !retried) {
    const wait = Number(res.headers.get('Retry-After') || 2);
    await new Promise((r) => setTimeout(r, Math.min(wait, 30) * 1000));
    return api(path, { method, body }, true);
  }
  if (!res.ok) throw new ApiError(res.status, (await res.text()).slice(0, 300));
  return res.status === 204 ? null : res.json();
}

// All tracks in a playlist. Spotify renamed /tracks → /items (and track → item)
// in 2026; try the new names first, fall back to the old ones.
export async function playlistTracks(id) {
  let first;
  let path = `/playlists/${id}/items?limit=50`;
  try {
    first = await api(path);
  } catch (e) {
    if (!(e instanceof ApiError) || e.status !== 404) throw e;
    path = `/playlists/${id}/tracks?limit=50`;
    first = await api(path);
  }
  const out = [];
  let page = first;
  for (;;) {
    for (const entry of page.items || []) {
      const t = entry.item || entry.track;
      if (!t || t.type !== 'track' || entry.is_local || !t.uri) continue;
      out.push({
        uri: t.uri,
        name: t.name,
        artists: (t.artists || []).map((a) => a.name).join(', '),
        durationMs: t.duration_ms,
      });
    }
    if (!page.next) break;
    page = await api(page.next);
  }
  return out;
}

export async function playlistName(id) {
  const p = await api(`/playlists/${id}?fields=name`);
  return p.name;
}

const playlistUrl = (p) => p.external_urls?.spotify || `https://open.spotify.com/playlist/${p.id}`;

// Adds songs to the end of a playlist (100 at a time). With replace, the first
// batch replaces whatever the playlist had.
async function putSongs(id, uris, replace) {
  for (let i = 0; i < Math.max(uris.length, replace ? 1 : 0); i += 100) {
    const chunk = uris.slice(i, i + 100);
    const method = replace && i === 0 ? 'PUT' : 'POST';
    try {
      await api(`/playlists/${id}/items`, { method, body: { uris: chunk } });
    } catch (e) {
      if (!(e instanceof ApiError) || e.status !== 404) throw e;
      await api(`/playlists/${id}/tracks`, { method, body: { uris: chunk } });
    }
  }
}

// Finds one of the user's own playlists whose description contains marker.
export async function findMyPlaylist(marker) {
  const me = await api('/me');
  let page = await api('/me/playlists?limit=50');
  for (;;) {
    const hit = (page.items || []).find((p) => p && p.owner?.id === me.id && (p.description || '').includes(marker));
    if (hit) return hit.id;
    if (!page.next) return null;
    page = await api(page.next);
  }
}

// Swaps the songs (and name/description) of an existing playlist. Returns its URL,
// or null if the playlist is gone (deleted in Spotify) so the caller can make a new one.
export async function replacePlaylist(id, name, description, uris) {
  let playlist;
  try {
    playlist = await api(`/playlists/${id}?fields=id,external_urls,owner`);
  } catch (e) {
    if (e instanceof ApiError && [403, 404].includes(e.status)) return null;
    throw e;
  }
  try {
    await api(`/playlists/${id}`, { method: 'PUT', body: { name, description } });
  } catch {
    // Renaming is a nicety; the songs matter.
  }
  await putSongs(id, uris, true);
  return playlistUrl(playlist);
}

// Creates a private playlist with these songs; returns { id, url }.
export async function createPlaylist(name, description, uris) {
  let playlist;
  try {
    playlist = await api('/me/playlists', { method: 'POST', body: { name, description, public: false } });
  } catch (e) {
    if (!(e instanceof ApiError) || ![403, 404, 405].includes(e.status)) throw e;
    const me = await api('/me');
    playlist = await api(`/users/${encodeURIComponent(me.id)}/playlists`, {
      method: 'POST',
      body: { name, description, public: false },
    });
  }
  await putSongs(playlist.id, uris, false);
  return { id: playlist.id, url: playlistUrl(playlist) };
}
