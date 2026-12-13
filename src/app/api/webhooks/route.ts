import { NextResponse } from 'next/server';
import type Stripe from 'stripe';
import { getStripe } from '@/lib/stripe';
import { processPaidSession } from '@/lib/payments';
import { logEvent } from '@/lib/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const sig = req.headers.get('stripe-signature');
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!sig || !secret) return NextResponse.json({ error: 'Missing signature or STRIPE_WEBHOOK_SECRET' }, { status: 400 });

  // The raw body is required for signature verification. Do not use req.json() here.
  const payload = await req.text();
  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(payload, sig, secret);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'bad signature';
    return NextResponse.json({ error: `Webhook signature verification failed: ${msg}` }, { status: 400 });
  }

  try {
    if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
      await processPaidSession(event.data.object as Stripe.Checkout.Session, 'webhook');
    } else {
      await logEvent({ at: new Date().toISOString(), type: event.type, note: 'Received, no action' });
    }
  } catch (err) {
    // Non-2xx makes Stripe retry, which is what we want for a transient KV failure.
    const msg = err instanceof Error ? err.message : 'handler error';
    await logEvent({ at: new Date().toISOString(), type: event.type, note: `Handler error: ${msg}` }).catch(() => {});
    return NextResponse.json({ error: msg }, { status: 500 });
  }
  return NextResponse.json({ received: true });
}
