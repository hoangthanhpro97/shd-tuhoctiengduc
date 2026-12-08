import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ADMIN_ROLE_DEFINITIONS } from '../lib/roles';
import { parseAdminEnv, resetAdminEnvCacheForTests } from '../lib/server/env';
import { createAdminSessionToken, verifyAdminSessionToken } from '../lib/server/session-token';
import { getDashboardKpiData } from '../lib/server/kpi-service';
import { getLeadSignalsDetail, listAdminLeads } from '../lib/server/leads-service';
import { getStudentDetail, listStudents } from '../lib/server/students-service';

vi.mock('server-only', () => ({}));
vi.mock('../lib/server/audit', () => ({
  listAdminAuditLogs: vi.fn(async () => []),
  recordAdminAuditLog: vi.fn(async () => ({
    id: 'audit-qh02-1',
    actorEmail: 'admin@shd.edu.vn',
    actorRole: 'admin',
    action: 'VIEW_STUDENT_DETAIL',
    targetType: 'learner',
    targetId: '1',
    metadata: {},
    createdAt: new Date().toISOString(),
  })),
}));

const repoRoot = process.cwd().replace(/\\/g, '/').endsWith('apps/admin')
  ? resolve(process.cwd(), '../..')
  : process.cwd();

describe('QH-02 Security & Environment Hardening (Q07, Q08, Q09)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetAdminEnvCacheForTests();
    (process.env as Record<string, string | undefined>).NODE_ENV = 'test';
    process.env.SHD_RUNTIME_STAGE = 'demo';
    process.env.ALLOW_ADMIN_DEMO_LOGIN = 'false';
    process.env.SHD_DEMO_MODE = 'false';
    process.env.ADMIN_SESSION_SECRET = 'qh02-dedicated-session-secret-32chars!';
    process.env.DATABASE_URL = 'postgresql://shd_staff_api:test@127.0.0.1:5432/shd_tuhoctiengduc';
  });

  it('Q07: enforces dedicated ADMIN_SESSION_SECRET (>= 32 chars) and fail-closed production guards without fallback secrets', () => {
    const baseDb = 'postgresql://shd_staff_api:secret@db.internal:5432/shd_prod';

    // 1. Missing ADMIN_SESSION_SECRET when other secrets ARE present must NEVER fall back
    expect(() =>
      parseAdminEnv({
        DATABASE_URL: baseDb,
        NODE_ENV: 'production',
        SHD_RUNTIME_STAGE: 'production',
        PII_ENCRYPTION_KEY: 'pii-key-that-must-never-be-reused-for-session-32ch',
        VISITOR_TOKEN_PEPPER: 'visitor-pepper-must-never-be-reused-for-session-32',
        PHONE_HASH_PEPPER: 'phone-pepper-must-never-be-reused-for-session-32ch',
      }),
    ).toThrow(/MISSING_ADMIN_SESSION_SECRET/u);

    // 2. Session secret < 32 chars rejected in production
    expect(() =>
      parseAdminEnv({
        DATABASE_URL: baseDb,
        NODE_ENV: 'production',
        SHD_RUNTIME_STAGE: 'production',
        ADMIN_SESSION_SECRET: 'too-short-24-characters!',
      }),
    ).toThrow(/MISSING_ADMIN_SESSION_SECRET/u);

    // 3. NODE_ENV=production without explicit SHD_RUNTIME_STAGE=demo NEVER silently activates Demo
    expect(() =>
      parseAdminEnv({
        DATABASE_URL: baseDb,
        NODE_ENV: 'production',
        ALLOW_ADMIN_DEMO_LOGIN: 'true',
        ADMIN_SESSION_SECRET: 'valid-production-session-secret-min-32ch!',
      }),
    ).toThrow(/DEMO_MISCONFIGURED_IN_PRODUCTION/u);

    expect(() =>
      parseAdminEnv({
        DATABASE_URL: baseDb,
        NODE_ENV: 'production',
        SHD_RUNTIME_STAGE: 'development',
        ADMIN_SESSION_SECRET: 'valid-production-session-secret-min-32ch!',
      }),
    ).toThrow(/DEMO_MISCONFIGURED_IN_PRODUCTION/u);

    // 4. Proper strict production passes cleanly
    const prod = parseAdminEnv({
      DATABASE_URL: baseDb,
      NODE_ENV: 'production',
      SHD_RUNTIME_STAGE: 'production',
      ALLOW_ADMIN_DEMO_LOGIN: 'false',
      SHD_DEMO_MODE: 'false',
      ADMIN_SESSION_SECRET: 'valid-production-session-secret-min-32ch!',
    });
    expect(prod.runtimeStage).toBe('production');
    expect(prod.isDemoMode).toBe(false);
    expect(prod.ALLOW_ADMIN_DEMO_LOGIN).toBe(false);
    expect(prod.demoConfigWarning).toBeNull();

    // 5. Demo mode requires explicit SHD_RUNTIME_STAGE=demo and warns if secret is short
    const demoWarn = parseAdminEnv({
      DATABASE_URL: baseDb,
      NODE_ENV: 'production',
      SHD_RUNTIME_STAGE: 'demo',
      ALLOW_ADMIN_DEMO_LOGIN: 'true',
    });
    expect(demoWarn.runtimeStage).toBe('demo');
    expect(demoWarn.isDemoMode).toBe(true);
    expect(demoWarn.demoConfigWarning).toContain('SHD_RUNTIME_STAGE=demo');

    // 6. Token helper rejects empty/short signing key
    expect(() => createAdminSessionToken(ADMIN_ROLE_DEFINITIONS.super_admin.defaultUser, '')).toThrow(
      /INVALID_ADMIN_SESSION_SIGNING_KEY/u,
    );
    expect(verifyAdminSessionToken('abc.def', 'short')).toBeNull();
  });

  it('Q08 (INV-40): queries v_masked_learners / v_staff_learners only and never executes direct SELECT on learners or guardians', async () => {
    const executedSql: string[] = [];
    const customExecutor = {
      query: vi.fn(async (sql: string) => {
        const normalized = sql.replace(/\s+/g, ' ').trim();
        executedSql.push(normalized);

        if (normalized.includes('FROM v_staff_learners lr') && normalized.includes('WHERE lr.id = $1')) {
          return {
            rows: [
              {
                id: '00000000-0000-4000-8000-000000000001',
                full_name: 'Hoc Vien View',
                phone_masked: '090****111',
                email: 'hv@example.com',
                age_group: 'university',
                is_under_18: false,
                phone_verified_at: new Date(),
                anonymized_at: null,
                learning_goal_code: 'ausbildung',
                learning_goal_name: 'Du học nghề Đức',
                target_level_code: 'B1',
                target_level_name: 'CEFR B1',
                exam_timeline: '1_3m',
                academic_notes: null,
                goal_updated_at: null,
                goal_updated_by: null,
                guardian_status: null,
                lead_temperature: 'warm',
                attempts_count: 0,
                graded_count: 0,
                latest_exam_level_code: null,
                latest_benchmark_status_code: null,
                latest_passing_percentage: null,
                latest_cefr_estimate: null,
                latest_percentage: null,
                latest_score: null,
                latest_max_score: null,
                last_attempt_at: null,
                created_at: new Date(),
              },
            ],
            rowCount: 1,
          };
        }
        if (normalized.includes('FROM leads ld JOIN v_staff_learners lr ON lr.id = ld.learner_id') && normalized.includes('WHERE ld.id = $1')) {
          return {
            rows: [
              {
                lead_id: '00000000-0000-4000-9000-000000000001',
                learner_id: '00000000-0000-4000-8000-000000000001',
                full_name: 'Hoc Vien View',
                phone_verified_at: new Date(),
                is_under_18: false,
                age_group: 'university',
                guardian_status: null,
                latest_career_consent: 'granted',
                marketing_opt_out_at: null,
                lifecycle_group: 'university_18b',
                lifecycle_tier: 'warm',
                lead_temperature: 'warm',
                expected_graduation_year: 2027,
                has_relatives_in_germany: false,
                latest_attempt_id: null,
              },
            ],
            rowCount: 1,
          };
        }
        return { rows: [], rowCount: 0 };
      }),
    };

    const user = ADMIN_ROLE_DEFINITIONS.super_admin.defaultUser;
    await getDashboardKpiData({ range: 'all', standard: 'all', executor: customExecutor as never });
    await listStudents({}, user.role, customExecutor as never);
    await getStudentDetail('00000000-0000-4000-8000-000000000001', user.role, customExecutor as never);
    await listAdminLeads(user, { source: 'live' }, customExecutor as never);
    await getLeadSignalsDetail('00000000-0000-4000-9000-000000000001', user, customExecutor as never);

    expect(executedSql.length).toBeGreaterThan(5);
    for (const sql of executedSql) {
      expect(sql).not.toMatch(/\b(?:FROM|JOIN)\s+(?:"?public"?\.)?"?learners"?\b/iu);
      expect(sql).not.toMatch(/\b(?:FROM|JOIN)\s+(?:"?public"?\.)?"?guardians"?\b/iu);
      expect(sql).not.toContain('phone_hash');
    }
    expect(executedSql.some((s) => s.includes('v_masked_learners'))).toBe(true);
    expect(executedSql.some((s) => s.includes('v_staff_learners'))).toBe(true);

    // Check migration 0043 SQL invariants
    const migrationSql = readFileSync(
      resolve(repoRoot, 'packages/db/drizzle/0043_db_least_privilege_inv40.sql'),
      'utf8',
    );
    expect(migrationSql).toContain('CREATE OR REPLACE VIEW "v_staff_learners" WITH (security_barrier = true)');
    expect(migrationSql).toContain('ALTER VIEW "v_staff_learners" OWNER TO shd_auth_admin');
    expect(migrationSql).toContain('REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLE "learners"');
    expect(migrationSql).toContain('get_lead_phone_envelope_for_reveal');
    expect(migrationSql).not.toMatch(/GRANT\s+(?:INSERT|UPDATE|DELETE)\b/iu);
  });
});
