import type Stripe from 'stripe';
import { computeSettlement, invoiceNumberFor, type Currency, type Payment } from './compliance';
import { getOrder, getPayment, logEvent, nextSeq, saveOrder, savePayment } from './store';

// Shared by the webhook and by the manual sync route, so both paths give the same result and stay idempotent.
export async function processPaidSession(session: Stripe.Checkout.Session, source: 'webhook' | 'sync'): Promise<Payment | null> {
  const orderId = session.client_reference_id || session.metadata?.orderId;
  if (!orderId) {
    await logEvent({ at: new Date().toISOString(), type: 'checkout.session.completed', note: 'Ignored: no orderId on session' });
    return null;
  }
  const order = await getOrder(orderId);
  if (!order) {
    await logEvent({ at: new Date().toISOString(), type: 'checkout.session.completed', orderId, note: 'Ignored: order not found' });
    return null;
  }
  if (session.payment_status !== 'paid') {
    await logEvent({ at: new Date().toISOString(), type: 'checkout.session.completed', orderId, note: `Waiting: payment_status=${session.payment_status}` });
    return null;
  }

  const existing = await getPayment(orderId);
  if (existing) {
    await logEvent({ at: new Date().toISOString(), type: 'checkout.session.completed', orderId, note: `Duplicate delivery ignored (${source})` });
    return existing;
  }

  const currency = (session.currency || order.currency).toUpperCase() as Currency;
  const amountForeign = (session.amount_total ?? Math.round(order.amountForeign * 100)) / 100;
  const s = computeSettlement(amountForeign, currency);
  const seq = await nextSeq('invoice');
  const pi = typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id ?? 'pi_unknown';

  const payment: Payment = {
    orderId,
    stripeSessionId: session.id,
    paymentIntentId: pi,
    amountForeign,
    currency,
    grossInr: s.grossInr,
    amountReceivedInr: s.amountReceivedInr,
    stripeFee: s.stripeFee,
    fxRate: s.fxRate,
    fircStatus: 'MATCHED',
    invoiceNumber: invoiceNumberFor(seq),
    paidAt: new Date().toISOString(),
    buyerName: session.customer_details?.name ?? undefined,
    buyerCountryCode: session.customer_details?.address?.country ?? undefined,
  };
  await savePayment(payment);
  await saveOrder({ ...order, status: 'PAID' });
  await logEvent({
    at: new Date().toISOString(),
    type: 'checkout.session.completed',
    orderId,
    note: `${source}: PAID ${amountForeign} ${currency}, invoice ${payment.invoiceNumber} generated, FIRC matched`,
  });
  return payment;
}
