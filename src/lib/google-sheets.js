// Minimal Google Sheets client that runs on Cloudflare Workers (no googleapis
// dependency). Authenticates as the calendar-sync service account using the
// JSON key in the GOOGLE_SERVICE_ACCOUNT_KEY secret.

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SHEETS_URL = 'https://sheets.googleapis.com/v4/spreadsheets';
const SCOPE = 'https://www.googleapis.com/auth/spreadsheets';

let cachedToken = null; // { token, expiresAt, email }

const encoder = new TextEncoder();

// Google sometimes has a brief hiccup. Sign-ins and reads are safe to repeat, so
// they get three tries, a moment apart, before giving up. Writes are never
// repeated: a write that seemed to fail may have gone through.
const TRIES = 3;
const TRY_TIMEOUT_MS = 4000;
const RETRY_WAIT_MS = 400; // then three times as long, plus a little randomness

async function fetchJsonWithRetry(url, init) {
  for (let attempt = 1; ; attempt += 1) {
    const lastTry = attempt === TRIES;
    try {
      const response = await fetch(url, { ...init, signal: AbortSignal.timeout(TRY_TIMEOUT_MS) });
      const temporary = response.status === 429 || response.status >= 500;
      if (!temporary || lastTry) return { response, data: await response.json() };
      await response.body?.cancel();
      console.warn(`Google returned ${response.status}; trying again (${attempt} of ${TRIES})`);
    } catch (error) {
      if (lastTry) throw error;
      console.warn(`Could not reach Google; trying again (${attempt} of ${TRIES})`, error);
    }
    await new Promise((resolve) => setTimeout(resolve, RETRY_WAIT_MS * 3 ** (attempt - 1) + Math.random() * 200));
  }
}

function base64Url(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function parseKey(env) {
  const raw = env.GOOGLE_SERVICE_ACCOUNT_KEY;
  if (!raw) throw new Error('GOOGLE_SERVICE_ACCOUNT_KEY is not set');
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error('GOOGLE_SERVICE_ACCOUNT_KEY is not valid JSON');
  }
}

async function getAccessToken(env) {
  const key = parseKey(env);
  if (cachedToken && cachedToken.email === key.client_email && cachedToken.expiresAt > Date.now() + 60_000) {
    return cachedToken.token;
  }

  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(encoder.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const claims = base64Url(
    encoder.encode(
      JSON.stringify({ iss: key.client_email, scope: SCOPE, aud: TOKEN_URL, iat: now, exp: now + 3600 })
    )
  );
  const pem = key.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const signingKey = await crypto.subtle.importKey(
    'pkcs8',
    der,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', signingKey, encoder.encode(`${header}.${claims}`));
  const assertion = `${header}.${claims}.${base64Url(new Uint8Array(signature))}`;

  const { response, data } = await fetchJsonWithRetry(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  });
  if (!response.ok) throw new Error(`Google auth failed: ${data.error_description || data.error || response.status}`);

  cachedToken = { token: data.access_token, expiresAt: Date.now() + data.expires_in * 1000, email: key.client_email };
  return cachedToken.token;
}

async function sheetsFetch(env, path, init = {}) {
  const token = await getAccessToken(env);
  const url = `${SHEETS_URL}/${path}`;
  const request = {
    ...init,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...init.headers },
  };
  const isRead = !init.method || init.method === 'GET';
  let response;
  let data;
  if (isRead) {
    ({ response, data } = await fetchJsonWithRetry(url, request));
  } else {
    response = await fetch(url, request);
    data = await response.json();
  }
  if (!response.ok) throw new Error(`Google Sheets error: ${data.error?.message || response.status}`);
  return data;
}

// Returns one array of rows per range, as raw values (dates as serial numbers).
export async function batchGet(env, sheetId, ranges) {
  const params = new URLSearchParams({ valueRenderOption: 'UNFORMATTED_VALUE', dateTimeRenderOption: 'SERIAL_NUMBER' });
  for (const range of ranges) params.append('ranges', range);
  const data = await sheetsFetch(env, `${sheetId}/values:batchGet?${params}`);
  return (data.valueRanges || []).map((valueRange) => valueRange.values || []);
}

// Values are parsed as if typed into the sheet (so "1/1/2027" becomes a date).
export async function appendRow(env, sheetId, range, row) {
  const params = new URLSearchParams({ valueInputOption: 'USER_ENTERED', insertDataOption: 'INSERT_ROWS' });
  return sheetsFetch(env, `${sheetId}/values/${encodeURIComponent(range)}:append?${params}`, {
    method: 'POST',
    body: JSON.stringify({ values: [row] }),
  });
}

export async function updateRange(env, sheetId, range, rows) {
  const params = new URLSearchParams({ valueInputOption: 'USER_ENTERED' });
  return sheetsFetch(env, `${sheetId}/values/${encodeURIComponent(range)}?${params}`, {
    method: 'PUT',
    body: JSON.stringify({ values: rows }),
  });
}

// Visitor-typed text must never be read as a formula.
export function safeCell(value, maxLength = 200) {
  const text = String(value ?? '').trim().slice(0, maxLength);
  return /^[=+\-@]/.test(text) ? `'${text}` : text;
}

// Writes several ranges in one request: [{ range: 'Tab!A1', values: [[...]] }, ...]
export async function batchUpdate(env, sheetId, data) {
  return sheetsFetch(env, `${sheetId}/values:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({ valueInputOption: 'USER_ENTERED', data }),
  });
}
