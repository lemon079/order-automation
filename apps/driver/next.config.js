const { config } = require('dotenv');
const { resolve } = require('path');

// Load .env from the monorepo root, same as apps/web does. Without this the
// driver app has no NEXT_PUBLIC_SUPABASE_* values, and createBrowserClient
// throws "Your project's URL and API key are required" as soon as the Realtime
// subscription mounts after login.
config({ path: resolve(__dirname, '../../.env.local') });

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'export',
  // Static export for Capacitor — no server-side features needed
  images: {
    unoptimized: true,
  },
  // Transpile monorepo workspace packages so Next.js can consume their TS source
  transpilePackages: ['@repo/shared'],
};

module.exports = nextConfig;
