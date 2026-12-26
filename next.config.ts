import type { NextConfig } from 'next';

// The Node service that talks to the TVs. In production the proxy in front sends these
// paths to it directly; this keeps everything on one address without that proxy too.
const service = process.env.SERVICE_URL || 'http://localhost:4000';

const config: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  compress: false, // the proxy in front does it, and live updates must not wait in a buffer
  serverExternalPackages: ['pg'],
  experimental: { proxyTimeout: 1_800_000 },
  rewrites: async () => [
    { source: '/tv', destination: `${service}/tv` },
    { source: '/tv/:path*', destination: `${service}/tv/:path*` },
    { source: '/media/:path*', destination: `${service}/media/:path*` },
    { source: '/api/upload', destination: `${service}/api/upload` },
    { source: '/api/live', destination: `${service}/api/live` },
    { source: '/api/live/events', destination: `${service}/api/live/events` },
  ],
  headers: async () => [{
    source: '/:path*',
    headers: [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'Referrer-Policy', value: 'same-origin' },
      { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=()' },
    ],
  }],
};
export default config;
