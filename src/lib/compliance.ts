// Pure business logic. No network, no framework imports, so it can be tested on its own.

export type Currency = 'USD' | 'GBP' | 'EUR';
export type Country = 'US' | 'UK' | 'EU';
export type Category = 'service' | 'goods';

export const COUNTRIES: { code: Country; label: string; currency: Currency }[] = [
  { code: 'US', label: 'United States', currency: 'USD' },
  { code: 'UK', label: 'United Kingdom', currency: 'GBP' },
  { code: 'EU', label: 'European Union', currency: 'EUR' },
];

// RBI purpose codes offered in the demo. Verify the code with your AD bank before real use.
export const PURPOSE_CODES: { code: string; label: string; category: Category }[] = [
  { code: 'P0802', label: 'P0802 - Software consultancy / implementation', category: 'service' },
  { code: 'P1006', label: 'P1006 - Business and management consultancy', category: 'service' },
  { code: 'P0103', label: 'P0103 - Advance receipts against export of goods', category: 'goods' },
];

// MOCK rates for the demo. Real settlement rate comes from Stripe / your bank.
export const MOCK_FX: Record<Currency, number> = { USD: 83.5, GBP: 105.5, EUR: 90.5 };
export const STRIPE_FEE_RATE = 0.03; // mock 3% all-in (card + cross-border + conversion)

export interface OrderInput {
  clientName: string;
  clientCountry: Country;
  amountForeign: number;
  currency: Currency;
  purposeCode: string;
  iecNumber: string;
  lutApplicable: boolean;
}

export interface Order extends OrderInput {
  orderId: string;
  orderNumber: string;
  status: 'DRAFT' | 'LINK_CREATED' | 'PAID';
  createdAt: string;
  checkoutUrl?: string;
  stripeSessionId?: string;
}

export interface Payment {
  orderId: string;
  stripeSessionId: string;
  paymentIntentId: string;
  amountForeign: number;
  currency: Currency;
  grossInr: number;
  amountReceivedInr: number;
  stripeFee: number;
  fxRate: number;
  fircStatus: 'MATCHED' | 'PENDING';
  invoiceNumber: string;
  paidAt: string;
  buyerName?: string;
  buyerCountryCode?: string;
}

export type CheckLevel = 'pass' | 'warn' | 'fail';
export interface Check { id: string; level: CheckLevel; message: string }

export function categoryOf(code: string): Category | null {
  return PURPOSE_CODES.find((p) => p.code === code)?.category ?? null;
}

export function expectedCurrency(country: Country): Currency {
  return COUNTRIES.find((c) => c.code === country)!.currency;
}

export function preflight(i: OrderInput): { ok: boolean; checks: Check[] } {
  const checks: Check[] = [];
  const add = (id: string, level: CheckLevel, message: string) => checks.push({ id, level, message });

  if (i.clientName.trim().length < 2) add('client', 'fail', 'Buyer name is required. Stripe India needs the buyer name on export payments.');
  else add('client', 'pass', 'Buyer name present.');

  if (!(i.amountForeign > 0)) add('amount', 'fail', 'Amount must be greater than zero.');
  else if (i.amountForeign > 100000) add('amount', 'warn', 'Large ticket. Confirm limits with your AD bank before sending the link.');
  else add('amount', 'pass', 'Amount is valid.');

  if (!/^[A-Z0-9]{10}$/i.test(i.iecNumber.trim())) add('iec', 'fail', 'IEC must be a 10 character alphanumeric code.');
  else add('iec', 'pass', 'IEC format is valid (format check only, not verified with DGFT).');

  const cat = categoryOf(i.purposeCode);
  if (!cat) add('purpose', 'fail', 'Select an RBI purpose code.');
  else add('purpose', 'pass', `Purpose code ${i.purposeCode} maps to ${cat === 'service' ? 'export of services' : 'export of goods'}.`);

  const exp = expectedCurrency(i.clientCountry);
  if (i.currency !== exp) add('currency', 'warn', `Buyer is in ${i.clientCountry}. ${exp} would be the natural invoice currency, ${i.currency} may add conversion cost for the buyer.`);
  else add('currency', 'pass', `Currency ${i.currency} matches the buyer country.`);

  if (!i.lutApplicable) add('lut', 'warn', 'No LUT. IGST at 18% would apply and be refunded later. Exports are normally supplied under LUT.');
  else add('lut', 'pass', 'Supply under LUT, zero-rated without IGST.');

  return { ok: !checks.some((c) => c.level === 'fail'), checks };
}

export function computeSettlement(amountForeign: number, currency: Currency) {
  const fxRate = MOCK_FX[currency];
  const grossInr = round2(amountForeign * fxRate);
  const stripeFee = round2(grossInr * STRIPE_FEE_RATE);
  const amountReceivedInr = round2(grossInr - stripeFee);
  return { fxRate, grossInr, stripeFee, amountReceivedInr };
}

export function fiscalYear(d = new Date()): string {
  const y = d.getFullYear();
  const start = d.getMonth() >= 3 ? y : y - 1;
  return `${start}-${String(start + 1).slice(2)}`;
}

export function invoiceNumberFor(seq: number, d = new Date()): string {
  return `EXP/${fiscalYear(d)}/${String(seq).padStart(4, '0')}`;
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function inr(n: number): string {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(n);
}

export function money(n: number, currency: string): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(n);
}

// Demo-only identifiers shown on the invoice. Replace with the seller's real data.
export const SELLER = {
  name: 'Bharat Digital Solutions Pvt Ltd',
  address: '4th Floor, Prestige Tech Park, Outer Ring Road, Bengaluru 560103, Karnataka, India',
  gstin: '29AABCB1234F1Z5 (mock)',
  lutNumber: 'AD2903261234567 dated 01-04-2026 (mock)',
  stateCode: '29',
};
