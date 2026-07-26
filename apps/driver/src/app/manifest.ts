import { MetadataRoute } from 'next';

// Baked at build time — `output: 'export'` has no server to generate it on.
export const dynamic = 'force-static';
 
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
      {
        src: '/icon',
        sizes: 'any',
        type: 'image/png',
      },
      {
        src: '/apple-icon',
        sizes: '180x180',
        type: 'image/png',
      },
    ],
  };
}
