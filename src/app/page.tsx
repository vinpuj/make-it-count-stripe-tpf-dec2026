'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { COUNTRIES, PURPOSE_CODES, expectedCurrency, inr, money, type Check, type Country, type Currency, type Order, type Payment } from '@/lib/compliance';

interface Row { order: Order; payment: Payment | null }
interface Ev { at: string; type: string; orderId?: string; note: string }

const input = 'w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none focus:ring-1 focus:ring-emerald-600';
const label = 'mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500';

const dot: Record<Check['level'], string> = { pass: 'bg-emerald-500', warn: 'bg-amber-500', fail: 'bg-red-500' };

export default function Dashboard() {
  const [rows, setRows] = useState<Row[]>([]);
  const [events, setEvents] = useState<Ev[]>([]);
  const [mode, setMode] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [checks, setChecks] = useState<Check[]>([]);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    clientName: 'Acme Robotics Inc.',
    clientCountry: 'US' as Country,
    amountForeign: '2500',
    currency: 'USD' as Currency,
    purposeCode: 'P0802',
    iecNumber: 'AABCB12345',
    lutApplicable: true,
  });

  const refresh = useCallback(async () => {
    try {
      const r = await fetch('/api/orders', { cache: 'no-store' });
      const d = await r.json();
      setRows(d.rows ?? []);
      setEvents(d.events ?? []);
      setMode(d.storeMode ?? '');
    } catch { /* ignore transient errors */ }
  }, []);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 2500);
    return () => clearInterval(t);
  }, [refresh]);

  function set<K extends keyof typeof form>(k: K, v: (typeof form)[K]) {
    setForm((f) => {
      const next = { ...f, [k]: v };
      if (k === 'clientCountry') next.currency = expectedCurrency(v as Country);
      return next;
    });
  }

  async function createOrder(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setChecks([]); setBusy('create');
    const r = await fetch('/api/orders', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...form, amountForeign: Number(form.amountForeign) }) });
    const d = await r.json();
    setChecks(d.checks ?? []);
    if (!r.ok) setError(d.error || 'Failed');
    setBusy(null);
    refresh();
  }

  async function genLink(orderId: string) {
    setError(''); setBusy(orderId);
    const r = await fetch('/api/checkout_sessions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ orderId }) });
    const d = await r.json();
    setBusy(null);
    if (!r.ok) { setError(d.error || 'Could not create link'); return; }
    try { await navigator.clipboard.writeText(d.url); } catch { /* clipboard may be blocked */ }
    refresh();
  }

  const paid = rows.filter((r) => r.payment);
  const totalInr = paid.reduce((s, r) => s + (r.payment?.amountReceivedInr ?? 0), 0);

  return (
    <main className="min-h-screen">
      <header className="bg-navy-900 text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4">
          <div>
            <h1 className="text-lg font-semibold tracking-tight">ExportSync <span className="text-emerald-400">India</span></h1>
            <p className="text-xs text-navy-100">Get paid in USD, GBP or EUR. Invoice and FIRC paperwork done when the money lands.</p>
          </div>
          <div className="text-right text-xs text-navy-100">
            <div>Stripe test mode</div>
            <div>Store: {mode || '...'}{mode === 'memory' ? ' (resets on restart)' : ''}</div>
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-6xl gap-6 px-5 py-6 lg:grid-cols-[380px_1fr]">
        <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-4 text-sm font-semibold text-navy-900">New export order</h2>
          <form onSubmit={createOrder} className="space-y-3">
            <div>
              <label className={label}>Client name</label>
              <input className={input} value={form.clientName} onChange={(e) => set('clientName', e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={label}>Country</label>
                <select className={input} value={form.clientCountry} onChange={(e) => set('clientCountry', e.target.value as Country)}>
                  {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
                </select>
              </div>
              <div>
                <label className={label}>Currency</label>
                <select className={input} value={form.currency} onChange={(e) => set('currency', e.target.value as Currency)}>
                  <option>USD</option><option>GBP</option><option>EUR</option>
                </select>
              </div>
            </div>
            <div>
              <label className={label}>Amount ({form.currency})</label>
              <input className={input} type="number" min="1" step="0.01" value={form.amountForeign} onChange={(e) => set('amountForeign', e.target.value)} />
            </div>
            <div>
              <label className={label}>RBI purpose code</label>
              <select className={input} value={form.purposeCode} onChange={(e) => set('purposeCode', e.target.value)}>
                {PURPOSE_CODES.map((p) => <option key={p.code} value={p.code}>{p.label}</option>)}
              </select>
            </div>
            <div>
              <label className={label}>IEC number</label>
              <input className={input} value={form.iecNumber} onChange={(e) => set('iecNumber', e.target.value)} />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.lutApplicable} onChange={(e) => set('lutApplicable', e.target.checked)} className="h-4 w-4 accent-emerald-600" />
              LUT applicable (supply without payment of IGST)
            </label>
            <button disabled={busy === 'create'} className="w-full rounded-md bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60">
              {busy === 'create' ? 'Checking...' : 'Run pre-flight check and save order'}
            </button>
          </form>

          {checks.length > 0 && (
            <ul className="mt-4 space-y-1.5 border-t border-slate-100 pt-3 text-xs">
              {checks.map((c) => (
                <li key={c.id} className="flex gap-2"><span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${dot[c.level]}`} /><span>{c.message}</span></li>
              ))}
            </ul>
          )}
          {error && <p className="mt-3 rounded bg-red-50 p-2 text-xs text-red-700">{error}</p>}
        </section>

        <div className="space-y-6">
          <section className="grid grid-cols-3 gap-3">
            <Stat title="Orders" value={String(rows.length)} />
            <Stat title="Paid" value={String(paid.length)} />
            <Stat title="Net received" value={inr(totalInr)} />
          </section>

          <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
            <h2 className="border-b border-slate-100 px-5 py-3 text-sm font-semibold text-navy-900">Recent orders</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs uppercase text-slate-500">
                  <tr><th className="px-5 py-2">Order</th><th className="px-3 py-2">Client</th><th className="px-3 py-2">Amount</th><th className="px-3 py-2">Status</th><th className="px-5 py-2 text-right">Action</th></tr>
                </thead>
                <tbody>
                  {rows.length === 0 && <tr><td colSpan={5} className="px-5 py-8 text-center text-slate-400">No orders yet. Create one on the left.</td></tr>}
                  {rows.map(({ order, payment }) => (
                    <tr key={order.orderId} className="border-t border-slate-100">
                      <td className="px-5 py-3 font-medium">{order.orderNumber}</td>
                      <td className="px-3 py-3">{order.clientName}<div className="text-xs text-slate-400">{order.clientCountry} · {order.purposeCode}</div></td>
                      <td className="px-3 py-3">{money(order.amountForeign, order.currency)}{payment && <div className="text-xs text-emerald-700">{inr(payment.amountReceivedInr)} net</div>}</td>
                      <td className="px-3 py-3"><Badge status={order.status} /></td>
                      <td className="px-5 py-3 text-right">
                        {order.status === 'PAID' ? (
                          <Link href={`/order/${order.orderId}`} className="rounded-md bg-navy-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-navy-700">Invoice and FIRC</Link>
                        ) : order.status === 'LINK_CREATED' && order.checkoutUrl ? (
                          <span className="inline-flex gap-2">
                            <a href={order.checkoutUrl} target="_blank" rel="noreferrer" className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700">Open link</a>
                            <button onClick={() => navigator.clipboard?.writeText(order.checkoutUrl!)} className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50">Copy</button>
                            <Link href={`/order/${order.orderId}`} className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50">Track</Link>
                          </span>
                        ) : (
                          <button disabled={busy === order.orderId} onClick={() => genLink(order.orderId)} className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60">
                            {busy === order.orderId ? 'Creating...' : 'Generate Payment Link'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-lg bg-navy-950 p-4 font-mono text-xs text-emerald-300 shadow-sm">
            <div className="mb-2 text-[11px] uppercase tracking-wider text-navy-100">Live webhook log</div>
            {events.length === 0 ? <div className="text-navy-100">Waiting for Stripe events...</div> : events.map((e, i) => (
              <div key={i} className="py-0.5"><span className="text-navy-100">{new Date(e.at).toLocaleTimeString()}</span> {e.type} {e.orderId ? `[${e.orderId}]` : ''} {e.note}</div>
            ))}
          </section>
        </div>
      </div>
    </main>
  );
}

function Stat({ title, value }: { title: string; value: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <div className="text-xs uppercase tracking-wide text-slate-500">{title}</div>
      <div className="mt-1 text-xl font-semibold text-navy-900">{value}</div>
    </div>
  );
}

function Badge({ status }: { status: Order['status'] }) {
  const m = { DRAFT: 'bg-slate-100 text-slate-700', LINK_CREATED: 'bg-amber-100 text-amber-800', PAID: 'bg-emerald-100 text-emerald-800' }[status];
  const t = { DRAFT: 'Draft', LINK_CREATED: 'Awaiting payment', PAID: 'Paid' }[status];
  return <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${m}`}>{t}</span>;
}
