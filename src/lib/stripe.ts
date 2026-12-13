import Stripe from 'stripe';

let _stripe: Stripe | null = null;
export function getStripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error('STRIPE_SECRET_KEY is not set');
  if (key.startsWith('sk_live_')) throw new Error('Live keys are refused. Use a test mode key (sk_test_...).');
  return (_stripe ??= new Stripe(key));
}
