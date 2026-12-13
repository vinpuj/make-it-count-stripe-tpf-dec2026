# ExportSync India

Get paid in USD, GBP or EUR, with the export paperwork done when the money lands.

Built for the Stripe x The Product Folks "Make it Count" hackathon, Bengaluru, 13 Dec 2026.

## The problem

An Indian agency bills a client in the US, gets paid, and then the real work starts.

- Someone creates the payment link in one tool and the export invoice by hand in another, with the right GSTIN, IEC, LUT declaration and INR equivalent.
- Someone checks the RBI purpose code and whether the supply qualifies as an export under LUT. A wrong code or a missing declaration means questions later.
- Days after the money arrives, someone matches the payment to the invoice, chases the bank for the remittance advice and FIRC, and keeps the file ready for the audit.
- Most agencies hand this to a Chartered Accountant, so every foreign payment adds a fee and a round trip of emails, screenshots and spreadsheets.

The work is repetitive and rule-based, and it sits between the payment and the books. It gets done late, done wrong, or billed by the hour.

## What it does and who it's for

ExportSync India turns a foreign payment into a finished export file. The agency creates an order, a pre-flight check catches errors before the link goes out, and the client pays through Stripe Checkout in USD, GBP or EUR. When the payment lands, a signed Stripe webhook generates the GST export invoice, matches payment to invoice and purpose code for bank reconciliation, and alerts the team on Slack. The CA reviews a finished, matched file instead of building it from scratch.

It is built for Indian IT and services agencies that bill foreign clients every month and pay a CA to assemble the paperwork.

## The flow

1. The exporter creates an order: client, country, amount, currency, RBI purpose code, IEC, LUT.
2. A pre-flight check flags problems before any link goes out (invalid IEC, missing purpose code, missing LUT, currency that does not fit the buyer's country).
3. "Generate Payment Link" creates a Stripe Checkout Session in the buyer's currency.
4. The buyer pays by card on Stripe's hosted page.
5. Stripe sends `checkout.session.completed` to `/api/webhooks`. The app verifies the signature, marks the order PAID, creates the invoice number, records the payment and posts to Slack.
6. The order page shows a printable "Export of Services" invoice with the declaration "SUPPLY MEANT FOR EXPORT UNDER LUT WITHOUT PAYMENT OF IGST", and a reconciliation panel with the Payment Intent, amount, FX rate and match status.

## How it uses Stripe

| Stripe piece | Where it fits |
| --- | --- |
| Checkout Sessions API | Creates the payment link in USD, GBP or EUR. Requires the buyer's billing name and address (Stripe India needs these on export payments). Carries the order ID in `client_reference_id` and metadata. |
| Payment Intents | Created by Checkout. The ID and description appear in the reconciliation panel and tie the payment to the invoice. |
| Webhooks | `checkout.session.completed` is verified with `stripe.webhooks.constructEvent` on the raw request body. The handler is idempotent, so duplicate deliveries are ignored. |
| Sessions retrieve API | Fallback that pulls the session from Stripe if the webhook is delayed, then runs the same handler. |
| Stripe CLI | Forwards events to localhost during development. |

Cards are the default payment method. `sepa_debit` and `ideal` can be tried with `PAYMENT_METHODS=card,sepa_debit,ideal` (EUR only, needs account enablement). The app falls back to card if Stripe rejects them.

## What is real and what is mocked

Real: Checkout Sessions in the buyer's currency, the signed webhook, idempotent processing, persistence, Slack messages.

Mocked and labelled in the UI:

- FX rates (1 USD = 83.5 INR, 1 GBP = 105.5 INR, 1 EUR = 90.5 INR) and a flat 3% fee. In production these come from Stripe settlement and balance transaction data.
- Seller GSTIN, LUT number and address on the invoice.
- The "FIRC Matched" status. This is a simulated match of invoice, payment and purpose code. Stripe does not issue a FIRC. The settlement advice comes through Stripe's banking partner, and the FIRC or e-FIRA comes from the exporter's own bank.

Purpose codes in the demo (P0802, P1006, P0103) should be confirmed with your bank before real use. This project is a demo and does not give tax or compliance advice.

## Stack

- Next.js (App Router), TypeScript, Tailwind CSS
- Stripe (test mode)
- Upstash Redis (the successor to Vercel KV) on Vercel, a local JSON file in development
- Slack incoming webhooks (optional)

## Run locally

1. Install Node 18.17 or newer and the Stripe CLI, then run `stripe login` and choose a sandbox account.
2. `npm install`
3. Copy `.env.example` to `.env.local` and set `STRIPE_SECRET_KEY` (an `sk_test_` key). Live keys are refused.
4. In one terminal: `stripe listen --forward-to localhost:3000/api/webhooks --events checkout.session.completed`. Put the printed `whsec_...` in `STRIPE_WEBHOOK_SECRET`.
5. In another terminal: `npm run dev`, then open http://localhost:3000.
6. Create an order, generate the link and pay with test card `4242 4242 4242 4242`, any future expiry, any CVC and a US address.

Restart `npm run dev` after editing `.env.local`.

## Deploy to Vercel

1. Import the repo in Vercel and set `STRIPE_SECRET_KEY`.
2. Under Storage, add Upstash for Redis and connect it to the project. This injects `KV_REST_API_URL` and `KV_REST_API_TOKEN`.
3. In the Stripe Dashboard (sandbox), add a webhook destination at `https://YOUR-APP.vercel.app/api/webhooks` for `checkout.session.completed`.
4. Add its signing secret to Vercel as `STRIPE_WEBHOOK_SECRET` and redeploy.
5. Optionally add `SLACK_WEBHOOK_URL`.

## Environment variables

| Variable | Purpose |
| --- | --- |
| `STRIPE_SECRET_KEY` | Stripe test mode secret key |
| `STRIPE_WEBHOOK_SECRET` | Signing secret of the webhook endpoint or CLI listener |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Upstash Redis. Leave blank locally to use `.data/store.json` |
| `SLACK_WEBHOOK_URL` | Optional. Posts "Payment received" and "Reconciliation matched" |
| `PAYMENT_METHODS` | Optional. Defaults to `card` |
| `NEXT_PUBLIC_BASE_URL` | Optional. Defaults to the request origin |

## Project structure

```
src/app/page.tsx                        Dashboard: order form, orders table, live webhook log
src/app/order/[id]/page.tsx             Printable invoice and reconciliation panel
src/app/api/orders/route.ts             List orders, create order with pre-flight
src/app/api/orders/[id]/route.ts        One order and its payment
src/app/api/orders/[id]/sync/route.ts   Fallback: reconcile from Stripe if the webhook is late
src/app/api/checkout_sessions/route.ts  Create the Checkout Session
src/app/api/webhooks/route.ts           Signature-verified webhook handler
src/lib/compliance.ts                   Pre-flight rules, FX, fee, invoice numbers
src/lib/payments.ts                     Idempotent paid-session handler
src/lib/notify.ts                       Slack notifications
src/lib/store.ts                        Redis store with local file fallback
src/lib/stripe.ts                       Stripe client, refuses live keys
```

## Limitations and next steps

- Refund and dispute webhooks.
- Real FX and fees from Stripe settlement data.
- Multiple sellers and IECs.
- Accounting export.
- Payment Links for recurring clients.

## Author

Vineet Pujari
