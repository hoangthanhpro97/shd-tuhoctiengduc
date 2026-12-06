import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

const repoRoot = resolve(fileURLToPath(new URL('../..', import.meta.url)));

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@shd/db', '@shd/contracts'],
  outputFileTracingRoot: repoRoot,
  outputFileTracingIncludes: {
    '/*': ['../../content/exams/*.json', '../../apps/web/data/diktat-imported.ts'],
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
        ],
      },
    ];
  },
};

export default nextConfig;
