/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // The Docker image builds with NEXT_OUTPUT=standalone (a self-contained server.js); local dev / `next start` are unaffected.
  output: process.env.NEXT_OUTPUT === 'standalone' ? 'standalone' : undefined,
  // public/ files are served with max-age=0 by default, so every page change revalidates each image and font.
  // Artwork may be replaced in place (no content hash), hence a day plus a week of stale-while-revalidate.
  async headers() {
    const art = 'public, max-age=86400, stale-while-revalidate=604800'
    return [
      { source: '/fonts/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] },
      ...['myoguard', 'brand', 'site', 'paper'].map((d) => ({ source: `/${d}/:path*`, headers: [{ key: 'Cache-Control', value: art }] }))
    ]
  }
}

export default nextConfig
