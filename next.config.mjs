/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: false,
  output: 'standalone',
  // The art of the main board never changes under the same address: see `?v=` in worlds/board/world.ts.
  headers: async () => [{ source: '/board/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] }],
};

export default nextConfig;
