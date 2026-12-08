import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ReactNode } from 'react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import nextConfig from '../next.config';
import robots from '../app/robots';
import { ADMIN_ROLE_DEFINITIONS } from '../lib/roles';
import { parseAdminEnv, resetAdminEnvCacheForTests } from '../lib/server/env';

vi.mock('server-only', () => ({}));
vi.mock('next/link', () => ({
  default: ({ href, children, className }: { href: string; children: ReactNode; className?: string }) =>
    createElement('a', { href, className }, children),
}));
vi.mock('next/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));

import { AdminShell } from '../components/AdminShell';
import { DemoLoginClient } from '../components/DemoLoginClient';

const repoRoot = process.cwd().replace(/\\/g, '/').endsWith('apps/admin')
  ? resolve(process.cwd(), '../..')
  : process.cwd();

describe('@shd/admin WP03 Demo Isolation, Noindex & Security Hygiene (FND-05 / FND-06)', () => {
  afterEach(() => {
    resetAdminEnvCacheForTests();
  });

  it('rejects demo flags or missing secret when SHD_RUNTIME_STAGE=production', () => {
    const baseDb = 'postgresql://user:pass@localhost:5432/shd';

    expect(() =>
      parseAdminEnv({
        DATABASE_URL: baseDb,
        NODE_ENV: 'production',
        SHD_RUNTIME_STAGE: 'production',
        ALLOW_ADMIN_DEMO_LOGIN: 'true',
        ADMIN_SESSION_SECRET: 'real-production-secret-32-characters',
      }),
    ).toThrow(/DEMO_MISCONFIGURED_IN_PRODUCTION/u);

    expect(() =>
      parseAdminEnv({
        DATABASE_URL: baseDb,
        NODE_ENV: 'production',
        SHD_RUNTIME_STAGE: 'production',
        SHD_DEMO_MODE: 'true',
        ADMIN_SESSION_SECRET: 'real-production-secret-32-characters',
      }),
    ).toThrow(/DEMO_MISCONFIGURED_IN_PRODUCTION/u);

    expect(() =>
      parseAdminEnv({
        DATABASE_URL: baseDb,
        NODE_ENV: 'production',
        SHD_RUNTIME_STAGE: 'production',
      }),
    ).toThrow(/MISSING_ADMIN_SESSION_SECRET/u);

    const prod = parseAdminEnv({
      DATABASE_URL: baseDb,
      NODE_ENV: 'production',
      SHD_RUNTIME_STAGE: 'production',
      ADMIN_SESSION_SECRET: 'real-production-secret-32-characters',
    });
    expect(prod.runtimeStage).toBe('production');
    expect(prod.isDemoMode).toBe(false);
    expect(prod.ALLOW_ADMIN_DEMO_LOGIN).toBe(false);
    expect(prod.demoConfigWarning).toBeNull();
  });

  it('isolates demo stage cleanly and warns when legacy production env enables demo without stage flag', () => {
    const baseDb = 'postgresql://user:pass@localhost:5432/shd';

    const isolatedDemo = parseAdminEnv({
      DATABASE_URL: baseDb,
      NODE_ENV: 'production',
      SHD_RUNTIME_STAGE: 'demo',
      ALLOW_ADMIN_DEMO_LOGIN: 'true',
      ADMIN_SESSION_SECRET: 'demo-staging-secret-1234',
    });
    expect(isolatedDemo.runtimeStage).toBe('demo');
    expect(isolatedDemo.isDemoMode).toBe(true);
    expect(isolatedDemo.ALLOW_ADMIN_DEMO_LOGIN).toBe(true);
    expect(isolatedDemo.demoConfigWarning).toBeNull();

    // Q07: NODE_ENV=production without explicit SHD_RUNTIME_STAGE=demo MUST fail closed
    expect(() =>
      parseAdminEnv({
        DATABASE_URL: baseDb,
        NODE_ENV: 'production',
        ALLOW_ADMIN_DEMO_LOGIN: 'true',
        ADMIN_SESSION_SECRET: 'real-production-secret-32-characters',
      }),
    ).toThrow(/DEMO_MISCONFIGURED_IN_PRODUCTION/u);

    expect(() =>
      parseAdminEnv({
        DATABASE_URL: baseDb,
        NODE_ENV: 'production',
        VISITOR_TOKEN_PEPPER: 'visitor-pepper-must-not-be-used-for-admin-session',
      }),
    ).toThrow(/MISSING_ADMIN_SESSION_SECRET/u);
  });

  it('renders demo isolation and misconfiguration banners in AdminShell and DemoLoginClient', () => {
    const demoHtml = renderToStaticMarkup(
      createElement(
        AdminShell,
        {
          user: ADMIN_ROLE_DEFINITIONS.super_admin.defaultUser,
          allowDemoLogin: true,
          studentWebUrl: 'http://localhost:3000',
          runtimeStage: 'demo',
          isDemoMode: true,
          demoConfigWarning: null,
          children: createElement('div', null, 'Body'),
        },
      ),
    );
    expect(demoHtml).toContain('Môi trường Demo Cô Lập');

    const warnHtml = renderToStaticMarkup(
      createElement(
        AdminShell,
        {
          user: ADMIN_ROLE_DEFINITIONS.super_admin.defaultUser,
          allowDemoLogin: true,
          studentWebUrl: 'http://localhost:3000',
          runtimeStage: 'demo',
          isDemoMode: true,
          demoConfigWarning: 'Cảnh báo thiếu SHD_RUNTIME_STAGE=demo',
          children: createElement('div', null, 'Body'),
        },
      ),
    );
    expect(warnHtml).toContain('role="alert"');
    expect(warnHtml).toContain('Cảnh báo thiếu SHD_RUNTIME_STAGE=demo');

    const loginProdHtml = renderToStaticMarkup(
      createElement(DemoLoginClient, {
        allowDemoLogin: false,
        runtimeStage: 'production',
        isDemoMode: false,
      }),
    );
    expect(loginProdHtml).toContain('SHD Admin Portal · Production');
    expect(loginProdHtml).toContain('ALLOW_ADMIN_DEMO_LOGIN=false');
  });

  it('enforces search-engine noindex headers and disallow robots policy on apps/admin', async () => {
    expect(robots()).toEqual({
      rules: [{ userAgent: '*', disallow: '/' }],
    });

    const headerGroups = await nextConfig.headers?.();
    const rootHeaders = headerGroups?.[0]?.headers ?? [];
    expect(rootHeaders).toEqual(
      expect.arrayContaining([
        { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
      ]),
    );
  });

  it('detects secrets and answer-key leaks without false positives on docs/admin or .env.example', async () => {
    interface CheckSecretsModule {
      collectRepoSecurityViolations: (rootDir?: string) => {
        trackedCount: number;
        violations: Array<{ file: string; pattern: string }>;
      };
      scanContentForSecrets: (relPath: string, content: string) => Array<{ file: string; pattern: string }>;
      scanPublicAssetForAnswerKeys: (relPath: string, content: string) => Array<{ file: string; pattern: string }>;
      scanClientModuleForAnswerKeyImports: (relPath: string, content: string) => Array<{ file: string; pattern: string }>;
    }

    const checkSecretsPath = resolve(repoRoot, 'scripts/check-secrets.mjs');
    const checkSecrets = (await import(/* @vite-ignore */ checkSecretsPath)) as CheckSecretsModule;
    const result = checkSecrets.collectRepoSecurityViolations(repoRoot);
    expect(result.violations).toEqual([]);

    expect(
      checkSecrets.scanContentForSecrets('.env.production', 'SECRET=123'),
    ).toHaveLength(1);
    expect(
      checkSecrets.scanContentForSecrets(
        'apps/web/lib/fake.ts',
        'const url = "postgresql://admin:RealPass987!@db.neon.tech/prod";',
      ),
    ).toHaveLength(1);
    expect(
      checkSecrets.scanPublicAssetForAnswerKeys(
        'apps/web/public/leak.json',
        '{"serverGradingKeys":[{"questionId":"q1"}]}',
      ),
    ).toHaveLength(1);
    expect(
      checkSecrets.scanClientModuleForAnswerKeyImports(
        'apps/web/components/BadClient.tsx',
        `'use client';\nimport { getExamStudyPayload } from '../lib/server/exam-answer-key-loader';\n`,
      ),
    ).toHaveLength(1);

    const exampleEnv = readFileSync(resolve(repoRoot, '.env.example'), 'utf8');
    expect(exampleEnv).toContain('SHD_RUNTIME_STAGE=');
    expect(exampleEnv).toContain('SHD_DEMO_MODE=');
    expect(checkSecrets.scanContentForSecrets('.env.example', exampleEnv)).toEqual([]);
  });
});
