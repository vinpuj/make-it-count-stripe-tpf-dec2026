'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { SELLER, categoryOf, inr, money, type Order, type Payment } from '@/lib/compliance';

export default function OrderPage() {
  const routeParams = useParams<{ id: string }>();
  const id = routeParams?.id as string;
  const [order, setOrder] = useState<Order | null>(null);
  const [payment, setPayment] = useState<Payment | null>(null);
  const [missing, setMissing] = useState(false);
  const polls = useRef(0);

  useEffect(() => {
    let stop = false;
    async function tick() {
      const r = await fetch(`/api/orders/${id}`, { cache: 'no-store' });
      if (r.status === 404) { setMissing(true); return; }
      const d = await r.json();
      if (stop) return;
      setOrder(d.order); setPayment(d.payment);
      if (!d.payment && d.order.status === 'LINK_CREATED') {
        polls.current += 1;
        // After ~6s without a webhook, ask the server to pull the session from Stripe (same idempotent handler).
        if (polls.current === 3 || (polls.current > 3 && polls.current % 5 === 0)) fetch(`/api/orders/${id}/sync`, { method: 'POST' }).catch(() => {});
      }
    }
    tick();
    const t = setInterval(() => { if (!payment) tick(); }, 2000);
    return () => { stop = true; clearInterval(t); };
  }, [id, payment]);

  if (missing) return <Shell><p>Order not found.</p></Shell>;
  if (!order) return <Shell><p className="text-slate-500">Loading...</p></Shell>;

  const isService = categoryOf(order.purposeCode) !== 'goods';

  if (!payment) {
    return (
      <Shell>
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-6">
          <h2 className="font-semibold text-amber-900">Waiting for payment on {order.orderNumber}</h2>
          <p className="mt-1 text-sm text-amber-800">The invoice and FIRC panel appear as soon as Stripe confirms the payment through the webhook.</p>
          {order.checkoutUrl && <a href={order.checkoutUrl} target="_blank" rel="noreferrer" className="mt-4 inline-block rounded-md bg-emerald-600 px-4 py-2 text-sm font-semibold text-white">Open payment page</a>}
          <p className="mt-3 text-xs text-amber-700">Test card: 4242 4242 4242 4242, any future date, any CVC.</p>
        </div>
      </Shell>
    );
  }

  const date = new Date(payment.paidAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

  return (
    <Shell>
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <article className="print-sheet rounded-lg border border-slate-200 bg-white p-8 shadow-sm">
          <div className="flex items-start justify-between border-b-2 border-navy-800 pb-4">
            <div>
              <h2 className="font-serif text-xl font-bold text-navy-900">{isService ? 'EXPORT OF SERVICES INVOICE' : 'EXPORT INVOICE'}</h2>
              <p className="text-xs text-slate-500">Tax invoice under Section 31 of the CGST Act, 2017</p>
            </div>
            <div className="text-right text-sm">
              <div className="font-semibold">{payment.invoiceNumber}</div>
              <div className="text-slate-500">{date}</div>
            </div>
          </div>

          <div className="grid gap-6 py-5 text-sm sm:grid-cols-2">
            <div>
              <div className="text-xs font-semibold uppercase text-slate-500">Supplier</div>
              <div className="font-semibold">{SELLER.name}</div>
              <div className="text-slate-600">{SELLER.address}</div>
              <div className="mt-1">GSTIN: {SELLER.gstin}</div>
              <div>IEC: {order.iecNumber.toUpperCase()}</div>
              <div>LUT No: {SELLER.lutNumber}</div>
            </div>
            <div>
              <div className="text-xs font-semibold uppercase text-slate-500">Recipient</div>
              <div className="font-semibold">{payment.buyerName || order.clientName}</div>
              <div className="text-slate-600">Country: {order.clientCountry}{payment.buyerCountryCode ? ` (${payment.buyerCountryCode})` : ''}</div>
              <div className="mt-1">Place of supply: Outside India</div>
              <div>Order ref: {order.orderNumber}</div>
            </div>
          </div>

          <table className="w-full border-t border-slate-200 text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr><th className="px-2 py-2 text-left">Description</th><th className="px-2 py-2 text-left">Purpose code</th><th className="px-2 py-2 text-right">Amount ({payment.currency})</th><th className="px-2 py-2 text-right">INR equivalent</th></tr>
            </thead>
            <tbody>
              <tr className="border-t border-slate-100">
                <td className="px-2 py-3">{isService ? 'Services exported' : 'Goods exported'} against {order.orderNumber}</td>
                <td className="px-2 py-3">{order.purposeCode}</td>
                <td className="px-2 py-3 text-right">{money(payment.amountForeign, payment.currency)}</td>
                <td className="px-2 py-3 text-right">{inr(payment.grossInr)}</td>
              </tr>
              <tr className="border-t border-slate-100"><td colSpan={3} className="px-2 py-2 text-right text-slate-500">IGST @ 0% (supply under LUT)</td><td className="px-2 py-2 text-right">{inr(0)}</td></tr>
              <tr className="border-t-2 border-navy-800 font-semibold"><td colSpan={3} className="px-2 py-3 text-right">Invoice total</td><td className="px-2 py-3 text-right">{inr(payment.grossInr)}</td></tr>
            </tbody>
          </table>
          <p className="mt-2 text-xs text-slate-500">Reference rate used: 1 {payment.currency} = {payment.fxRate} INR (demo rate).</p>

          <p className="mt-6 rounded border border-navy-800 p-3 text-center text-xs font-bold tracking-wide text-navy-900">
            {order.lutApplicable ? 'SUPPLY MEANT FOR EXPORT UNDER LUT WITHOUT PAYMENT OF IGST' : 'SUPPLY MEANT FOR EXPORT ON PAYMENT OF IGST, REFUND TO BE CLAIMED'}
          </p>
          <p className="mt-6 text-right text-xs text-slate-500">Authorised signatory, {SELLER.name}</p>
        </article>

        <aside className="no-print space-y-4">
          <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="text-sm font-semibold text-navy-900">FIRC reconciliation</h3>
            <dl className="mt-3 space-y-2 text-sm">
              <Row k="Payment Intent" v={payment.paymentIntentId} mono />
              <Row k="Charged" v={money(payment.amountForeign, payment.currency)} />
              <Row k="FX rate (demo)" v={`1 ${payment.currency} = ${payment.fxRate} INR`} />
              <Row k="Gross INR" v={inr(payment.grossInr)} />
              <Row k="Stripe fee (3%, demo)" v={`- ${inr(payment.stripeFee)}`} />
              <Row k="Net INR to settle" v={inr(payment.amountReceivedInr)} strong />
            </dl>
            <div className="mt-4 rounded-md bg-emerald-50 px-3 py-2 text-center text-sm font-semibold text-emerald-800 ring-1 ring-emerald-200">
              FIRC Matched - Ready for Bank Settlement
            </div>
            <p className="mt-2 text-xs text-slate-500">
              This is a simulated match of invoice, payment and purpose code. Stripe does not issue the FIRC. The settlement advice comes from Stripe&apos;s banking partner and the FIRC or e-FIRA from your AD bank.
            </p>
          </div>
          <button onClick={() => window.print()} className="w-full rounded-md bg-navy-800 px-4 py-2 text-sm font-semibold text-white hover:bg-navy-700">Print or save as PDF</button>
          <Link href="/" className="block text-center text-sm text-navy-700 underline">Back to dashboard</Link>
        </aside>
      </div>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen">
      <header className="no-print bg-navy-900 text-white">
        <div className="mx-auto max-w-6xl px-5 py-4"><Link href="/" className="text-lg font-semibold">ExportSync <span className="text-emerald-400">India</span></Link></div>
      </header>
      <div className="mx-auto max-w-6xl px-5 py-6">{children}</div>
    </main>
  );
}

function Row({ k, v, mono, strong }: { k: string; v: string; mono?: boolean; strong?: boolean }) {
  return (
    <div className="flex justify-between gap-3"><dt className="text-slate-500">{k}</dt><dd className={`text-right ${mono ? 'break-all font-mono text-xs' : ''} ${strong ? 'font-semibold text-navy-900' : ''}`}>{v}</dd></div>
  );
}
