import type { Metadata, Viewport } from 'next';
import './globals.css';

const appUrl = process.env.NEXT_PUBLIC_DRIVER_APP_URL?.trim();

export const metadata: Metadata = {
  title: {
    template: '%s | Order Automation Driver',
    default: 'Order Automation Driver',
  },
  description: 'Driver portal for managing and fulfilling deliveries.',
  openGraph: {
    title: 'Order Automation Driver',
    description: 'Driver portal for managing and fulfilling deliveries.',
    ...(appUrl ? { url: appUrl } : {}),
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
  viewportFit: 'cover',
  themeColor: '#0f766e',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" style={{ colorScheme: 'light', background: '#f8fafc' }}>
      <body
        style={{
          margin: 0,
          background: '#f8fafc',
          color: '#0f172a',
          fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        }}
      >
        <main style={{ maxWidth: 480, margin: '0 auto', minHeight: '100dvh', background: '#f8fafc' }}>
          {children}
        </main>
      </body>
    </html>
  );
}
