import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

const repoRoot = resolve(fileURLToPath(new URL('../..', import.meta.url)));

const nextConfig: NextConfig = {
  reactStrictMode: true,
  outputFileTracingRoot: repoRoot,
  outputFileTracingIncludes: {
    '/*': ['../../content/exams/*.json'],
  },
};

export default nextConfig;
