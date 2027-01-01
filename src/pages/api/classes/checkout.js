// POST from the /classes registration form → a Stripe Checkout page.
// The price is always worked out here from the sheet, never taken from the form.
// "option" is "series" (this series only) or "bundle" (Balboa 1 + the Balboa 2
// after it, advance only).
// The checkout holds the spot for 10 minutes (src/lib/classes/holds.js).

import { isPreview, RATES, ROLES, WAIVER_VERSION } from '../../../lib/classes/config.js';
import { loadClasses, shortDay } from '../../../lib/classes/model.js';
import { getEnv } from '../../../lib/classes/env.js';
import { CHECKOUT_COOKIE, CHECKOUT_MINUTES, releaseHold, spotIsHeld } from '../../../lib/classes/holds.js';
import { createCheckoutSession, StripeNotConfiguredError } from '../../../lib/stripe.js';

export const prerender = false;

const seeOther = (location) => new Response(null, { status: 303, headers: { Location: location } });

export async function POST(context) {
  const { request, locals, cookies } = context;

  const form = await request.formData();
  const seriesKey = String(form.get('series') || '');
  const role = String(form.get('role') || '');
  const rate = String(form.get('rate') || '');
  const isBundle = String(form.get('option') || 'series') === 'bundle';
  const back = (problem) => seeOther(`/classes?series=${encodeURIComponent(seriesKey)}&problem=${problem}#register`);

  if (!ROLES.includes(role) || !RATES.includes(rate)) return back('choose');
  // The waiver checkbox carries the version the page showed; an old page has to agree again.
  if (String(form.get('waiver') || '') !== WAIVER_VERSION) return back('waiver');
  const waiverAgreedAt = new Date().toISOString();

  const env = getEnv(locals);
  let classes;
  let series;
  try {
    classes = await loadClasses(env);
    series = classes.openSeries.find((s) => s.key === seriesKey);
  } catch (error) {
    console.error('classes checkout: could not read the sheet', error);
    return back('unavailable');
  }
  if (!series) return back('closed');

  const bundle = isBundle ? series.bundle : null;
  if (isBundle && !bundle?.available) return back('bundle-closed');
  const spotsLeft = bundle ? bundle.spotsLeft : series.spotsLeft;
  if (spotsLeft[role] <= 0) return back(`full-${role.toLowerCase()}`);

  const total = (bundle ? bundle.prices : series.prices)[rate];

  const origin = new URL(request.url).origin;
  const description = bundle
    ? `Beginner Balboa 1 + 2 bundle · from ${shortDay(series.firstClass)} · ${role}`
    : `${series.title} · from ${shortDay(series.firstClass)} · ${role}`;
  const classCount = series.weeks.length + (bundle ? bundle.partner.weeks.length : 0);
  const metadata = {
    series: series.key,
    ...(bundle ? { bundle_with: bundle.partnerKey } : {}),
    role,
    rate,
    amount: total,
    pricing: bundle ? 'advance' : series.pricing,
    classes: classCount,
    class: bundle ? 'Balboa 1 + 2' : series.name,
    waiver: WAIVER_VERSION,
    waiver_agreed_at: waiverAgreedAt,
    // "Email me about future classes and events" (unticked by default).
    announcements: form.get('announcements') === 'yes' ? 'yes' : 'no',
    // Marks test payments made on a preview build, so the live site's webhook
    // (which shares the Stripe sandbox's events) never records them.
    ...(isPreview(env) ? { site: 'preview' } : {}),
  };

  try {
    const session = await createCheckoutSession(env, {
      mode: 'payment',
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: 'usd',
            unit_amount: Math.round(total * 100),
            product_data: {
              name: description,
              description: `${classCount} Wednesdays · ${rate} rate${!bundle && series.pricing === 'door' ? ' (door)' : ''}`,
            },
          },
        },
      ],
      custom_fields: [{ key: 'full_name', label: { type: 'custom', custom: 'Full name' }, type: 'text' }],
      metadata,
      payment_intent_data: { description, metadata },
      success_url: `${origin}/classes/thanks?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/api/classes/cancel?series=${series.key}`,
      expires_at: Math.floor(Date.now() / 1000) + CHECKOUT_MINUTES * 60,
    });

    let held = true;
    try {
      held = await spotIsHeld(env, {
        classes,
        seriesKeys: [series.key, ...(bundle ? [bundle.partnerKey] : [])],
        role,
        mine: session,
        previousId: cookies.get(CHECKOUT_COOKIE)?.value,
      });
    } catch (error) {
      // Can't see who else is checking out: let them register rather than
      // turn everyone away. The sheet's count was still checked above.
      console.error('classes checkout: could not check held spots', error);
    }
    if (!held) {
      await releaseHold(env, session.id);
      return back(`held-${role.toLowerCase()}`);
    }
    cookies.set(CHECKOUT_COOKIE, session.id, {
      path: '/', maxAge: CHECKOUT_MINUTES * 60, httpOnly: true, secure: origin.startsWith('https:'), sameSite: 'lax',
    });
    return seeOther(session.url);
  } catch (error) {
    if (error instanceof StripeNotConfiguredError) return back('stripe-not-set-up');
    console.error('classes checkout: Stripe error', error);
    return back('payment');
  }
}
