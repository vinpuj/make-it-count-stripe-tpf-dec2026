import { NextResponse } from 'next/server';
import type Stripe from 'stripe';
import { getStripe } from '@/lib/stripe';
import { getOrder, saveOrder } from '@/lib/store';
import { money } from '@/lib/compliance';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function methodsFor(currency: string): string[] {
  const wanted = (process.env.PAYMENT_METHODS || 'card').split(',').map((s) => s.trim()).filter(Boolean);
  // sepa_debit and ideal only work for EUR.
  return wanted.filter((m) => (m === 'sepa_debit' || m === 'ideal' ? currency === 'EUR' : true));
}

export async function POST(req: Request) {
  const { orderId } = (await req.json()) as { orderId?: string };
  if (!orderId) return NextResponse.json({ error: 'orderId required' }, { status: 400 });
  const order = await getOrder(orderId);
  if (!order) return NextResponse.json({ error: 'Order not found' }, { status: 404 });
  if (order.status === 'PAID') return NextResponse.json({ error: 'Order already paid' }, { status: 409 });

  const origin = process.env.NEXT_PUBLIC_BASE_URL || new URL(req.url).origin;
  const stripe = getStripe();
  const currency = order.currency.toLowerCase();

  const build = (methods: string[]): Stripe.Checkout.SessionCreateParams => ({
    mode: 'payment',
    payment_method_types: methods as Stripe.Checkout.SessionCreateParams.PaymentMethodType[],
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency,
          unit_amount: Math.round(order.amountForeign * 100),
          product_data: {
            name: `${order.orderNumber} - Export of services`,
            description: `Invoice for ${order.clientName}, ${money(order.amountForeign, order.currency)}`,
          },
        },
      },
    ],
    // Stripe India requires buyer name and address on export payments.
    billing_address_collection: 'required',
    client_reference_id: order.orderId,
    metadata: { orderId: order.orderId, orderNumber: order.orderNumber, purposeCode: order.purposeCode },
    payment_intent_data: {
      description: `Export of services ${order.orderNumber} to ${order.clientName}`,
      metadata: { orderId: order.orderId, purposeCode: order.purposeCode },
    },
    success_url: `${origin}/order/${order.orderId}?paid=1`,
    cancel_url: `${origin}/?cancelled=${order.orderId}`,
  });

  try {
    let methods = methodsFor(order.currency);
    let session: Stripe.Checkout.Session;
    try {
      session = await stripe.checkout.sessions.create(build(methods));
    } catch (e) {
      if (methods.length === 1 && methods[0] === 'card') throw e;
      methods = ['card']; // Account may not have sepa_debit / ideal enabled. Fall back to cards.
      session = await stripe.checkout.sessions.create(build(methods));
    }
    await saveOrder({ ...order, status: 'LINK_CREATED', stripeSessionId: session.id, checkoutUrl: session.url ?? undefined });
    return NextResponse.json({ url: session.url, sessionId: session.id, methods });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Stripe error';
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
