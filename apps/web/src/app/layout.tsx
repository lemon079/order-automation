import type { Metadata } from "next";
import { Analytics } from '@vercel/analytics/next';
import "./globals.css";

export const metadata: Metadata = {
  title: {
    template: '%s | Order Automation Admin',
    default: 'Order Automation Admin',
  },
  description: 'Manage and automate your order workflows effortlessly.',
  openGraph: {
    title: 'Order Automation Admin',
    description: 'Manage and automate your order workflows effortlessly.',
    url: 'https://admin.yourdomain.com',
    siteName: 'Order Automation',
    images: [
      {
        url: '/og-image.png',
        width: 1200,
        height: 630,
      },
    ],
    locale: 'en_US',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Order Automation Admin',
    description: 'Manage and automate your order workflows effortlessly.',
    creator: '@yourhandle',
  },
};

import { Inter } from 'next/font/google';
import { AppProviders } from '@/providers/app-providers';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning className={inter.variable}>
      <body
        className={`antialiased tabular-nums font-sans`}
        style={{ fontFeatureSettings: '"tnum" 1' }}
      >
        <AppProviders>
          {children}
        </AppProviders>
        <Analytics />
      </body>
    </html>
  );
}
