# ExportSync India

Indian exporter creates an order, runs a pre-flight check, sends a Stripe Checkout link in USD, GBP or EUR. When the buyer pays, a signed webhook marks the order PAID, generates a GST export invoice and matches the payment for FIRC reconciliation.

## Folder structure

```
src/app/page.tsx                       Dashboard: order form, orders table, live webhook log
src/app/order/[id]/page.tsx            Printable export invoice + FIRC reconciliation panel
src/app/api/orders/route.ts            GET list, POST create (runs pre-flight)
src/app/api/orders/[id]/route.ts       GET one order + payment
src/app/api/orders/[id]/sync/route.ts  Fallback: pull session from Stripe if webhook missed
src/app/api/checkout_sessions/route.ts POST create Checkout Session, save to store, return url
src/app/api/webhooks/route.ts          Verifies signature on raw body, handles checkout.session.completed
src/lib/compliance.ts                  Pre-flight rules, FX, fee, invoice numbers (pure)
src/lib/store.ts                       Upstash Redis (KV) with in-memory fallback
src/lib/payments.ts                    Idempotent paid-session handler shared by webhook and sync
src/lib/stripe.ts                      Stripe client (refuses live keys)
```

## 1. Run locally (about 5 minutes)

1. Install Node 18.17 or newer. Install the Stripe CLI and run `stripe login`.
2. In this folder: `npm install`
3. Copy `.env.example` to `.env.local` and set `STRIPE_SECRET_KEY` (sk_test_...). Leave KV vars blank, the app then uses memory.
4. Terminal A: `npm run stripe:listen`. Copy the `whsec_...` it prints into `STRIPE_WEBHOOK_SECRET` in `.env.local`.
5. Terminal B: `npm run dev`, open http://localhost:3000
6. Create an order, click Generate Payment Link, pay with 4242 4242 4242 4242, any future date and CVC, any name and address.
7. Watch the webhook log on the dashboard, then open Invoice and FIRC.

Restart `npm run dev` after editing `.env.local`.

## 2. Deploy to Vercel

1. Push the folder to a GitHub repo and import it in Vercel.
2. Vercel Dashboard > Storage > add an Upstash Redis database from the Marketplace and connect it to the project. This injects `KV_REST_API_URL` and `KV_REST_API_TOKEN` (and possibly `UPSTASH_REDIS_REST_*`, both are read). Vercel KV itself was retired and migrated to Upstash Redis, so this is the current equivalent.
3. Project Settings > Environment Variables: add `STRIPE_SECRET_KEY`. Add `STRIPE_WEBHOOK_SECRET` after step 4.
4. Deploy, then do the webhook setup below, then redeploy once so the secret is picked up.

## 3. Stripe webhook against the live URL

1. Stripe Dashboard (test mode) > Developers > Webhooks > Add endpoint.
2. URL: `https://YOUR-APP.vercel.app/api/webhooks`
3. Events: `checkout.session.completed` and `checkout.session.async_payment_succeeded`.
4. Copy the Signing secret (whsec_...) into Vercel as `STRIPE_WEBHOOK_SECRET` and redeploy.

## What is real and what is mocked

Real: Checkout Session in the buyer's currency, signed webhook, idempotent processing, KV persistence.
Mocked and labelled in the UI: FX rates (1 USD = 83.5 INR), the 3% fee, GSTIN, LUT number, seller details.
The "FIRC Matched" badge is a simulated reconciliation. Stripe does not issue a FIRC. For India export payouts the settlement advice comes from Stripe's banking partner and the FIRC or e-FIRA from your own AD bank.
Purpose codes should be confirmed with your bank. P1006 is business and management consultancy, not goods, so the goods option here is P0103.
Cards are the default. sepa_debit and ideal need EUR and account enablement. Set `PAYMENT_METHODS=card,sepa_debit,ideal` to try them, the app falls back to card on rejection.
