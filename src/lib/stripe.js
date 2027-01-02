// Minimal Stripe client for Cloudflare Workers (plain fetch, no SDK).
// Secrets: STRIPE_SECRET_KEY (sk_test_… or sk_live_…) and STRIPE_WEBHOOK_SECRET (whsec_…).

import { isPreview } from './classes/config.js';

const API = 'https://api.stripe.com/v1';
const encoder = new TextEncoder();

export class StripeNotConfiguredError extends Error {
  constructor() {
    super('STRIPE_SECRET_KEY is not set');
  }
}

// Preview builds (any branch except main) only ever use a test key: a live key
// there is ignored, so a test sign-up on a preview can't charge a real card.
function secretKey(env) {
  const key = String(env.STRIPE_SECRET_KEY || '');
  return isPreview(env) && key.startsWith('sk_live_') ? '' : key;
}

export function stripeConfigured(env) {
  return Boolean(secretKey(env));
}

// Registrations made with a test key are tagged "test" so they never count toward
// the real class totals once the live key is in place.
export function stripeMode(env) {
  return secretKey(env).startsWith('sk_live_') ? 'live' : 'test';
}

// Stripe takes nested params as form fields: line_items[0][price_data][currency]=usd
function encodeForm(value, prefix = '', out = new URLSearchParams()) {
  for (const [key, item] of Object.entries(value)) {
    if (item === undefined || item === null) continue;
    const name = prefix ? `${prefix}[${key}]` : key;
    if (typeof item === 'object') encodeForm(item, name, out);
    else out.append(name, String(item));
  }
  return out;
}

async function stripeRequest(env, method, path, params) {
  if (!stripeConfigured(env)) throw new StripeNotConfiguredError();
  const response = await fetch(`${API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${secretKey(env)}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: params ? encodeForm(params).toString() : undefined,
  });
  const data = await response.json();
  if (!response.ok) throw new Error(`Stripe error: ${data.error?.message || response.status}`);
  return data;
}

export function createCheckoutSession(env, params) {
  return stripeRequest(env, 'POST', '/checkout/sessions', params);
}

// Every checkout created since a time (Unix seconds), newest first.
export async function listCheckoutSessions(env, since) {
  const sessions = [];
  for (;;) {
    const last = sessions[sessions.length - 1];
    const query = new URLSearchParams({ 'created[gte]': since, limit: 100, ...(last ? { starting_after: last.id } : {}) });
    const page = await stripeRequest(env, 'GET', `/checkout/sessions?${query}`);
    sessions.push(...page.data);
    if (!page.has_more || page.data.length === 0) return sessions;
  }
}

// Closes an unpaid checkout page; Stripe refuses if it's already paid or closed.
export function expireCheckoutSession(env, sessionId) {
  return stripeRequest(env, 'POST', `/checkout/sessions/${encodeURIComponent(sessionId)}/expire`);
}

export function retrieveCheckoutSession(env, sessionId) {
  return stripeRequest(env, 'GET', `/checkout/sessions/${encodeURIComponent(sessionId)}`);
}

// Stripe's fee on a payment, in dollars (e.g. 2.91). Looks the charge up by its
// payment intent, which works on every Stripe API version (older accounts have
// no payment_intent.latest_charge). Throws with the reason when there's no fee,
// so the roster can show it.
//
// Card payments in Checkout are captured asynchronously, so when
// checkout.session.completed arrives the charge usually has no balance
// transaction (and no fee) yet; it appears a few seconds later with a
// charge.updated event. `tries` > 1 waits and asks again in that case.
export async function paymentFee(env, paymentIntentId, { tries = 1, waitMs = 1500 } = {}) {
  if (!/^pi_[A-Za-z0-9]+$/.test(String(paymentIntentId))) return null;
  const query = new URLSearchParams({ payment_intent: paymentIntentId, 'expand[]': 'data.balance_transaction' });
  for (let attempt = 1; ; attempt++) {
    const charges = await stripeRequest(env, 'GET', `/charges?${query}`);
    const charge = charges?.data?.find((c) => c.status === 'succeeded') ?? charges?.data?.[0];
    const fee = charge?.balance_transaction?.fee;
    if (typeof fee === 'number') return fee / 100;
    if (!charge) throw new Error(`Stripe has no charge for ${paymentIntentId}`);
    if (charge.balance_transaction) throw new Error(`Stripe returned no fee for ${paymentIntentId}`);
    if (attempt >= tries) throw new Error(`Stripe hasn't settled the fee for ${paymentIntentId} yet`);
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }
}

function toHex(buffer) {
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// Checks the Stripe-Signature header and returns the parsed event, or throws.
export async function verifyWebhook(payload, signatureHeader, secret, toleranceSeconds = 300) {
  if (!secret) throw new Error('STRIPE_WEBHOOK_SECRET is not set');
  if (!signatureHeader) throw new Error('Missing Stripe-Signature header');

  const parts = signatureHeader.split(',').map((part) => part.split('='));
  const timestamp = parts.find(([k]) => k === 't')?.[1];
  const signatures = parts.filter(([k]) => k === 'v1').map(([, v]) => v);
  if (!timestamp || signatures.length === 0) throw new Error('Malformed Stripe-Signature header');
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > toleranceSeconds) throw new Error('Stripe webhook is too old');

  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
  ]);
  const expected = toHex(await crypto.subtle.sign('HMAC', key, encoder.encode(`${timestamp}.${payload}`)));
  if (!signatures.some((signature) => timingSafeEqual(signature, expected))) {
    throw new Error('Stripe webhook signature does not match');
  }
  return JSON.parse(payload);
}
