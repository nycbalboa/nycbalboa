// Keeps this browser's BPM settings in step with the signed-in person's copy on
// the site (/api/bpm/settings, stored in the nycbalboa D1 database). Signing in is
// the site's "Sign in with Google". Without a sign-in, everything still works on
// this device alone.

import { mergeSettings, sameSettings } from './merge.js';
import * as settings from './settings.js';

const URL_ = '/api/bpm/settings';
let state = { status: 'checking', email: null }; // checking | signed-out | on | unavailable | error
let onStatus = () => {};
let timer = null;
let busy = false;
let again = false;

function setStatus(status, email = state.email, message = '') {
  state = { status, email, message };
  onStatus(state);
}

async function call(method, body) {
  const res = await fetch(URL_, {
    method,
    credentials: 'same-origin',
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401) return { signedOut: true };
  if (res.status === 503) return { unavailable: true };
  if (!res.ok) throw new Error(`Saving settings failed (${res.status}).`);
  return res.json();
}

// Fetch the stored copy, merge it with this device's, and send back anything new.
export async function pull() {
  try {
    const r = await call('GET');
    if (r.signedOut) return setStatus('signed-out', null);
    if (r.unavailable) return setStatus('unavailable', null);
    const merged = mergeSettings(settings.getData(), r.data);
    if (!sameSettings(merged, settings.getData())) settings.replaceWith(merged);
    setStatus('on', r.email);
    if (!sameSettings(merged, r.data)) push();
  } catch (e) {
    setStatus('error', state.email, e.message);
  }
}

async function push() {
  if (busy) {
    again = true;
    return;
  }
  busy = true;
  try {
    const r = await call('PUT', settings.getData());
    if (r.signedOut) return setStatus('signed-out', null);
    if (r.unavailable) return setStatus('unavailable', null);
    // Keep anything changed here while the request was out.
    const merged = mergeSettings(settings.getData(), r.data);
    if (!sameSettings(merged, settings.getData())) settings.replaceWith(merged);
    setStatus('on', r.email);
  } catch (e) {
    setStatus('error', state.email, e.message);
  } finally {
    busy = false;
    if (again) {
      again = false;
      push();
    }
  }
}

// Removes the stored copy (this device keeps its own).
export async function forget() {
  const r = await call('DELETE');
  if (!r.signedOut) setStatus('on', state.email, 'Removed your settings from the site.');
}

export function start(statusCallback) {
  onStatus = statusCallback;
  settings.onChange((source) => {
    if (source !== 'local' || state.status !== 'on') return;
    clearTimeout(timer);
    timer = setTimeout(push, 800);
  });
  // Pick up changes made on another device when coming back to this page.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && state.status === 'on') pull();
  });
  pull();
}

export const signInUrl = () => `/api/auth/google/signin?next=${encodeURIComponent('/bpm/')}`;
export const signOutUrl = () => `/api/auth/signout?next=${encodeURIComponent('/bpm/')}`;
