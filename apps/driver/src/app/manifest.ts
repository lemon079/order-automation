import { MetadataRoute } from 'next';

// Baked at build time — `output: 'export'` has no server to generate it on.
export const dynamic = 'force-static';

/**
 * The icons are static files under public/, not generated routes.
 *
 * They used to point at /icon and /apple-icon, which were next/og routes. That
 * cannot work in a static export: an edge-runtime route has no server to run
 * on, `next build` warned that edge was incompatible with force-static, and
 * then emitted nothing — so both URLs returned 404 on the deployed app and this
 * manifest referenced two files that did not exist.
 *
 * The 192 and 512 sizes are not arbitrary. Chrome wants both present and
 * reachable before it treats the app as installable, so with the old 404s a
 * driver may never have been offered "Add to home screen" at all.
 *
 * `maskable` lets Android crop to whatever shape the launcher uses without
 * clipping the truck, since the glyph sits well inside the safe area.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Order Automation Driver',
    short_name: 'Driver',
    description: 'Driver portal for managing and fulfilling deliveries.',
    start_url: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#0d9488',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
