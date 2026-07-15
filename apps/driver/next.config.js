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
