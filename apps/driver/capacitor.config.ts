import { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.orderautomation.driver',
  appName: 'Driver',
  webDir: 'out',
  server: {
    // In development, point to the Next.js dev server.
    // In production, the static export in ./out is used.
    url: process.env.CAP_SERVER_URL || undefined,
    cleartext: false,
    allowNavigation: ['*'],
  },
};

export default config;
