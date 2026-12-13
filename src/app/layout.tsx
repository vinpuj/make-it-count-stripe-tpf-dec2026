import './globals.css';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'ExportSync India',
  description: 'Export payments, GST export invoices and FIRC reconciliation for Indian exporters, powered by Stripe.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
