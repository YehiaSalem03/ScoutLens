/**
 * The browser only ever talks to its own origin (`/api/*`), which Next rewrites
 * to the Nest API. That keeps CORS out of the browser path and lets one Compose network name
 * (`http://api:3001`) serve both server components and client fetches.
 *
 * API_URL is read when `next build` runs (rewrites are baked into the routes manifest), so the
 * Dockerfile takes it as a build arg rather than a runtime variable.
 */
import { fileURLToPath } from 'node:url';

const API_URL = process.env.API_URL ?? 'http://localhost:3001';

const PREVIEW_ASSETS = ['./app/og-fonts/*.ttf', './public/statsbomb-logo.png', './public/og.png'];

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  // Monorepo: trace dependencies from the repo root so workspace packages land in the standalone output.
  outputFileTracingRoot: fileURLToPath(new URL('../..', import.meta.url)),
  // The workspace packages ship TypeScript source with extensionless imports.
  transpilePackages: ['@scoutlens/shared', '@scoutlens/api-client'],
  // The link-preview images read their fonts and logo from disk at request time, which the file
  // tracer cannot see; list them so the standalone output carries them.
  outputFileTracingIncludes: {
    '/**/opengraph-image': PREVIEW_ASSETS,
    '/demo/card': PREVIEW_ASSETS,
    // Home's image sits in a route group, so Next serves it as `/opengraph-image-<hash>`, which
    // the pattern above does not match. The tracer happens to find these files by itself today;
    // this keeps them listed if it stops.
    '/opengraph-image*': PREVIEW_ASSETS,
  },
  poweredByHeader: false,
  // `next dev` otherwise writes apps/web/AGENTS.md and upgrade notes into the working tree.
  agentRules: false,
  // The rewrite proxy drops a request after 30s by default; a chat turn that waits out the AI
  // provider's per-minute rate limit can take longer than that.
  experimental: { agentUpgrade: false, proxyTimeout: 120_000 },
  // Next compresses, because neither deployment in docs/DEPLOY.md has a proxy that does. Compression
  // would hold a stream back until a block fills, so the streams must stay out of it: Nest marks the
  // replay `no-transform`, and the chat's x-ndjson is not a type the compressor touches.
  compress: true,
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${API_URL}/:path*` }];
  },
};

export default nextConfig;
