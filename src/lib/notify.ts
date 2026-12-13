import { inr, money, type Order, type Payment } from './compliance';

// Slack incoming webhook. Optional: with no SLACK_WEBHOOK_URL it does nothing.
// Never throws, so a Slack outage cannot make Stripe retry the webhook.
export async function postSlack(payload: Record<string, unknown>): Promise<'sent' | 'skipped' | 'failed'> {
  const url = process.env.SLACK_WEBHOOK_URL;
  if (!url) return 'skipped';
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(3000),
    });
    return res.ok ? 'sent' : 'failed';
  } catch {
    return 'failed';
  }
}

export function paymentReceivedMessage(order: Order, p: Payment) {
  const buyer = p.buyerName || order.clientName;
  return {
    text: `Payment received from ${buyer}: ${money(p.amountForeign, p.currency)} for ${order.orderNumber}`,
    blocks: [
      { type: 'header', text: { type: 'plain_text', text: 'Payment received' } },
      {
        type: 'section',
        fields: [
          { type: 'mrkdwn', text: `*Client*\n${buyer}` },
          { type: 'mrkdwn', text: `*Order*\n${order.orderNumber}` },
          { type: 'mrkdwn', text: `*Amount*\n${money(p.amountForeign, p.currency)}` },
          { type: 'mrkdwn', text: `*Net INR (demo rate)*\n${inr(p.amountReceivedInr)}` },
        ],
      },
      { type: 'context', elements: [{ type: 'mrkdwn', text: `Stripe ${p.paymentIntentId}` }] },
    ],
  };
}

export function reconciliationMessage(order: Order, p: Payment) {
  return {
    text: `Reconciliation matched for ${order.orderNumber}, invoice ${p.invoiceNumber}`,
    blocks: [
      { type: 'header', text: { type: 'plain_text', text: 'Reconciliation matched' } },
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `Invoice *${p.invoiceNumber}* matched to payment for *${order.orderNumber}* (purpose code ${order.purposeCode}). Ready for bank settlement. This is a simulated match, the FIRC or e-FIRA still comes from the bank.`,
        },
      },
    ],
  };
}
