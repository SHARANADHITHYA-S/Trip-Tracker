import type { ReactNode } from 'react';
import Link from 'next/link';
import './globals.css';
import { isDemoStore } from '../server/runtime.ts';

export const metadata = { title: 'Trip Tracker', description: 'Personal trip expense tracker' };
export const dynamic = 'force-dynamic';

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN">
      <body>
        <header className="top">
          <Link href="/" className="brand">Trip Tracker</Link>
        </header>
        {isDemoStore() && (
          <p className="banner" role="status">
            Local test store (no DATABASE_URL). Use synthetic data only. Real trips belong on the personal laptop with PostgreSQL.
          </p>
        )}
        <main>{children}</main>
      </body>
    </html>
  );
}
