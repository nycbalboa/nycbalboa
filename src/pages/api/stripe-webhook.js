// Stripe calls this after a payment or refund. Point a Stripe webhook at
// https://nycbalboa.com/api/stripe-webhook with the events:
//   checkout.session.completed, checkout.session.async_payment_succeeded,
//   charge.refunded, charge.updated
// charge.updated fills in the Stripe fee once it settles: card payments are
// captured asynchronously, so the fee often isn't there yet at checkout.

import { getEnv } from '../../lib/classes/env.js';
import { fillMissingFees, markRefunded, recordStripeRegistration } from '../../lib/classes/registrations.js';
import { verifyWebhook } from '../../lib/stripe.js';
import { afterRegistration } from '../../lib/classes/mailing-list.js';
import { isPreview } from '../../lib/classes/config.js';

export const prerender = false;

export async function POST({ request, locals }) {
  const env = getEnv(locals);
  const payload = await request.text();

  let event;
  try {
    event = await verifyWebhook(payload, request.headers.get('stripe-signature'), env.STRIPE_WEBHOOK_SECRET);
  } catch (error) {
    console.warn('stripe webhook rejected:', error.message);
    return new Response('Invalid signature', { status: 400 });
  }

  try {
    const object = event.data?.object;
    // A preview build's test payment belongs to its test sheet (its thanks page
    // records it there); the live site ignores it, and a preview ignores real ones.
    const fromPreview = object?.metadata?.site === 'preview';
    if (event.type.startsWith('checkout.session.') && fromPreview !== isPreview(env)) {
      return Response.json({ ok: true, ignored: 'other site' });
    }
    if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
      const { welcome, ...result } = await recordStripeRegistration(env, object);
      // Whichever of this webhook and the thanks page adds the rows sends the
      // welcome email (and joins the email list if asked), after responding.
      if (welcome) afterRegistration(locals, env, welcome);
      // The fee usually settles a few seconds after checkout. The student's
      // thanks page never waits for it; this webhook does (Stripe doesn't mind),
      // whether it or the thanks page added the row.
      if ((result.recorded || result.reason === 'already-recorded') && result.fee == null && object.payment_intent) {
        const mode = object.livemode ? 'live' : 'test';
        const fees = await fillMissingFees(env, mode, String(object.payment_intent), { tries: 5 });
        return Response.json({ ok: true, ...result, fees });
      }
      return Response.json({ ok: true, ...result });
    }
    if (event.type === 'charge.refunded' && object?.refunded && object.payment_intent) {
      const updated = await markRefunded(env, object.payment_intent);
      return Response.json({ ok: true, updated });
    }
    if (event.type === 'charge.updated' && object?.status === 'succeeded' && object.balance_transaction && object.payment_intent) {
      const result = await fillMissingFees(env, object.livemode ? 'live' : 'test', object.payment_intent);
      return Response.json({ ok: true, ...result });
    }
    return Response.json({ ok: true, ignored: event.type });
  } catch (error) {
    // A 500 makes Stripe retry later, so a sheet outage doesn't lose a registration.
    console.error('stripe webhook failed:', error);
    return new Response('Could not record the event', { status: 500 });
  }
}
