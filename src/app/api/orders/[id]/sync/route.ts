import { NextResponse } from 'next/server';
import { getStripe } from '@/lib/stripe';
import { processPaidSession } from '@/lib/payments';
import { getOrder } from '@/lib/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Safety net for the demo: if the webhook has not arrived (CLI not running, endpoint misconfigured),
// pull the session from Stripe and run the same handler. Idempotent, so it never double-processes.
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> | { id: string } }) {
  const { id } = await ctx.params;
  const order = await getOrder(id);
  if (!order?.stripeSessionId) return NextResponse.json({ error: 'No Stripe session on this order' }, { status: 404 });
  const session = await getStripe().checkout.sessions.retrieve(order.stripeSessionId);
  const payment = await processPaidSession(session, 'sync');
  return NextResponse.json({ paid: Boolean(payment), payment });
}
