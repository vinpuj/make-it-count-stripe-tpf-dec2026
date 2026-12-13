import { NextResponse } from 'next/server';
import { preflight, type Order, type OrderInput } from '@/lib/compliance';
import { getOrder, getPayment, indexOrder, listEvents, listOrderIds, nextSeq, saveOrder, storeMode } from '@/lib/store';

export const dynamic = 'force-dynamic';

export async function GET() {
  const ids = await listOrderIds(25);
  const rows = await Promise.all(ids.map(async (id) => ({ order: await getOrder(id), payment: await getPayment(id) })));
  const events = await listEvents(12);
  return NextResponse.json({ rows: rows.filter((r) => r.order), events, storeMode });
}

export async function POST(req: Request) {
  const body = (await req.json()) as Partial<OrderInput>;
  const input: OrderInput = {
    clientName: String(body.clientName ?? ''),
    clientCountry: (body.clientCountry ?? 'US') as OrderInput['clientCountry'],
    amountForeign: Number(body.amountForeign ?? 0),
    currency: (body.currency ?? 'USD') as OrderInput['currency'],
    purposeCode: String(body.purposeCode ?? ''),
    iecNumber: String(body.iecNumber ?? ''),
    lutApplicable: Boolean(body.lutApplicable),
  };
  const result = preflight(input);
  if (!result.ok) return NextResponse.json({ ...result, error: 'Pre-flight compliance check failed' }, { status: 422 });

  const seq = await nextSeq('order');
  const orderId = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  const order: Order = {
    ...input,
    orderId,
    orderNumber: `ORD-${String(seq).padStart(4, '0')}`,
    status: 'DRAFT',
    createdAt: new Date().toISOString(),
  };
  await saveOrder(order);
  await indexOrder(orderId);
  return NextResponse.json({ order, checks: result.checks });
}
