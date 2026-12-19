// "Sign in with Google" for the whole site. Signing in only establishes WHO
// someone is (a verified Google email); each page decides what they may do
// (e.g. the door page checks the classes sheet's "Door access" tab).
// The callback creates sessions for organizers on that tab, and for anyone
// signing in from the BPM page (/bpm); see src/pages/api/auth/google/callback.js.
//
// Secrets (Cloudflare Worker secrets; .dev.vars locally):
//   GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET  (Google Cloud OAuth client
//     "nycbalboa website", redirect URI https://nycbalboa.com/api/auth/google/callback)
//   SESSION_SECRET  (any long random string; changing it signs everyone out)
//   PREVIEW_ADMIN_PASSWORD  (preview builds only, see previewSignInConfigured)

import { isPreview } from './classes/config.js';

export const SESSION_COOKIE = 'nycb_session';
export const STATE_COOKIE = 'nycb_signin_state';
const SESSION_DAYS = 30;
const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const encoder = new TextEncoder();

export function googleConfigured(env) {
  return Boolean(env.GOOGLE_OAUTH_CLIENT_ID && env.GOOGLE_OAUTH_CLIENT_SECRET && env.SESSION_SECRET);
}

// Preview builds can't use Google sign-in: Google needs every sign-in address
// registered in advance, and each preview has its own address. So on a preview
// (and only there) organizers sign in with an email from the TEST sheet's
// "Door access" tab plus a shared password, the PREVIEW_ADMIN_PASSWORD secret
// on the Worker's Previews Base. Previews only ever see test data.
export function previewSignInConfigured(env) {
  return isPreview(env) && Boolean(env.PREVIEW_ADMIN_PASSWORD && env.SESSION_SECRET);
}

export function authConfigured(env) {
  return googleConfigured(env) || previewSignInConfigured(env);
}

export async function previewPasswordMatches(env, password) {
  if (!previewSignInConfigured(env)) return false;
  // Compare HMACs so the check takes the same time whatever was typed.
  const [a, b] = await Promise.all([hmac(env.SESSION_SECRET, String(password ?? '')), hmac(env.SESSION_SECRET, env.PREVIEW_ADMIN_PASSWORD)]);
  return sameString(a, b);
}

// ── small helpers ───────────────────────────────────────────────────────────

function base64UrlEncode(text) {
  let binary = '';
  for (const byte of encoder.encode(text)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecode(value) {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=');
  return new TextDecoder().decode(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)));
}

async function hmac(secret, text) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(text)));
  return [...signature].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function sameString(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export const normalizeEmail = (email) => String(email || '').trim().toLowerCase();

// Where to go after signing in: only paths on this site, never another site.
export function safeNext(next) {
  const path = String(next || '');
  return path.startsWith('/') && !path.startsWith('//') && !path.includes('\\') ? path : '/';
}

// ── Google sign-in ──────────────────────────────────────────────────────────

export const redirectUri = (origin) => `${origin}/api/auth/google/callback`;

// Google only accepts the redirect address registered for https://nycbalboa.com,
// and sign-in cookies don't carry across www/non-www. So sign-in always runs on
// this one address. (Local previews on other hosts are left alone.)
export const CANONICAL_ORIGIN = 'https://nycbalboa.com';

export function canonicalUrl(url) {
  const isOurs = url.hostname === 'nycbalboa.com' || url.hostname.endsWith('.nycbalboa.com');
  if (!isOurs || url.origin === CANONICAL_ORIGIN) return null;
  return new URL(url.pathname + url.search, CANONICAL_ORIGIN);
}

export function googleSignInUrl(env, origin, state) {
  const params = new URLSearchParams({
    client_id: env.GOOGLE_OAUTH_CLIENT_ID,
    redirect_uri: redirectUri(origin),
    response_type: 'code',
    scope: 'openid email profile',
    state,
    prompt: 'select_account',
  });
  return `${AUTH_URL}?${params}`;
}

export function newState() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Swaps Google's one-time code for the signed-in person's verified email. The
// ID token comes straight from Google's token endpoint over HTTPS (using our
// client secret), so its contents can be trusted without re-checking the signature.
export async function emailFromGoogle(env, origin, code, fetchImpl = fetch) {
  const response = await fetchImpl(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_OAUTH_CLIENT_ID,
      client_secret: env.GOOGLE_OAUTH_CLIENT_SECRET,
      redirect_uri: redirectUri(origin),
      grant_type: 'authorization_code',
    }),
  });
  const data = await response.json();
  if (!response.ok || !data.id_token) throw new Error(`Google sign-in failed: ${data.error_description || data.error || response.status}`);

  const claims = JSON.parse(base64UrlDecode(data.id_token.split('.')[1] || ''));
  const issuerOk = claims.iss === 'https://accounts.google.com' || claims.iss === 'accounts.google.com';
  if (!issuerOk || claims.aud !== env.GOOGLE_OAUTH_CLIENT_ID || claims.exp * 1000 < Date.now()) {
    throw new Error('Google sign-in returned an unexpected token');
  }
  if (!claims.email || claims.email_verified !== true) throw new Error('Google account email is not verified');
  return normalizeEmail(claims.email);
}

// ── session cookie ──────────────────────────────────────────────────────────

export async function createSession(env, email, now = Date.now()) {
  const payload = base64UrlEncode(JSON.stringify({ email: normalizeEmail(email), exp: now + SESSION_DAYS * 86_400_000 }));
  return `${payload}.${await hmac(env.SESSION_SECRET, payload)}`;
}

export async function readSession(env, value, now = Date.now()) {
  const [payload, signature] = String(value || '').split('.');
  if (!payload || !signature || !env.SESSION_SECRET) return null;
  if (!sameString(signature, await hmac(env.SESSION_SECRET, payload))) return null;
  try {
    const session = JSON.parse(base64UrlDecode(payload));
    return session.exp > now && session.email ? session : null;
  } catch {
    return null;
  }
}

export const sessionCookieOptions = (secure) => ({
  path: '/',
  maxAge: SESSION_DAYS * 86_400,
  sameSite: 'lax',
  httpOnly: true,
  secure,
});

// The signed-in person's email, or null.
export async function getSignedInEmail(cookies, env) {
  if (!authConfigured(env)) return null;
  const session = await readSession(env, cookies.get(SESSION_COOKIE)?.value);
  return session?.email ?? null;
}

export function signOut(cookies) {
  cookies.delete(SESSION_COOKIE, { path: '/' });
}
