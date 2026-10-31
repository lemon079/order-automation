import type { Metadata, Viewport } from 'next';
import { Analytics } from '@vercel/analytics/next';
import './globals.css';

export const metadata: Metadata = {
  title: {
    template: '%s | Order Automation Driver',
    default: 'Order Automation Driver',
  },
  description: 'Driver portal for managing and fulfilling deliveries.',
  openGraph: {
    title: 'Order Automation Driver',
    description: 'Driver portal for managing and fulfilling deliveries.',
    url: 'https://driver.yourdomain.com',
    siteName: 'Order Automation Driver',
    locale: 'en_US',
    type: 'website',
  },
  twitter: {
    card: 'summary',
    title: 'Order Automation Driver',
    description: 'Driver portal for managing and fulfilling deliveries.',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // Light-only by design: this app is used outdoors in direct sunlight, where
    // a dark UI washes out. The OS colour-scheme preference is ignored.
    // Colours mirror the web app's tokens: --background 210 40% 98% (#f8fafc)
    // on --foreground 222.2 84% 4.9% (#020817).
    <html lang="en" style={{ colorScheme: 'light', background: '#f8fafc' }}>
      <body
        style={{
          margin: 0,
          background: '#f8fafc',
          color: '#020817',
          fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        }}
      >
        <main style={{ maxWidth: 480, margin: '0 auto', minHeight: '100dvh', background: '#f8fafc' }}>
          {children}
        </main>
        <Analytics />
      </body>
    </html>
  );
}
