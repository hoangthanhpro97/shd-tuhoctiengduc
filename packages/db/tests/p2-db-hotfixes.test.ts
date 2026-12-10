import fs from 'node:fs';
import path from 'node:path';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = process.cwd().replace(/\\/g, '/').endsWith('packages/db')
  ? resolve(process.cwd(), '../..')
  : process.cwd();

const MIGRATION_0045_PATH = path.join(repoRoot, 'packages/db/drizzle/0045_p2_db_hotfixes.sql');
const ROLLBACK_0045_PATH = path.join(
  repoRoot,
  'packages/db/drizzle/rollback/0045_p2_db_hotfixes.down.sql',
);
const LEAD_GATE_SERVICE_PATH = path.join(repoRoot, 'apps/web/lib/server/lead-gate-service.ts');

describe('P2-DB-HOTFIX Migration 0045 static security & atomicity invariants', () => {
  it('enforces SECURITY DEFINER, pg_catalog search_path, zero direct learners/guardians SELECT for shd_app, atomic start_audio_play and revokes shd_analytics_owner schema CREATE', () => {
    expect(fs.existsSync(MIGRATION_0045_PATH)).toBe(true);
    expect(fs.existsSync(ROLLBACK_0045_PATH)).toBe(true);

    const sql = fs.readFileSync(MIGRATION_0045_PATH, 'utf8');
    const sqlNoComments = sql.replace(/--[^\n]*/gu, '');
    const rollbackSql = fs.readFileSync(ROLLBACK_0045_PATH, 'utf8');
    const leadGateCode = fs.readFileSync(LEAD_GATE_SERVICE_PATH, 'utf8');

    // 1. Never grant raw SELECT on learners/guardians to shd_app or PUBLIC
    expect(sqlNoComments).not.toMatch(/GRANT\s+SELECT[\s\S]*?(?:learners|guardians)[\s\S]*?(?:shd_app|PUBLIC)/iu);

    // 2. Career consent RPC invariants
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.check_learner_career_consent_eligibility(');
    expect(sql).toContain('SECURITY DEFINER');
    expect(sql).toContain('SET search_path = pg_catalog, public');
    expect(sql).toContain('ALTER FUNCTION public.check_learner_career_consent_eligibility(varchar, uuid, uuid) OWNER TO shd_auth_admin;');
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.check_learner_career_consent_eligibility(varchar, uuid, uuid) FROM PUBLIC;');
    expect(sql).toContain('GRANT EXECUTE ON FUNCTION public.check_learner_career_consent_eligibility(varchar, uuid, uuid) TO shd_app;');

    // Never return PII fields from check_learner_career_consent_eligibility
    expect(sql).not.toMatch(/check_learner_career_consent_eligibility[\s\S]*?(?:phone_encrypted|phone_hash|email|full_name)/iu);

    // 3. Hardened record_consent blocks revoked/opted-out marketing consent
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.record_consent(');
    expect(sql).toContain("COALESCE(v_latest_career_action = 'revoked', false) OR COALESCE(v_marketing_opted_out, false)");
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.record_consent(varchar, uuid, uuid, varchar, varchar, uuid) FROM PUBLIC;');

    // 4. Atomic start_audio_play fixes NULL + 1 & serializes concurrent attempts
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.start_audio_play(');
    expect(sql).toContain('FOR UPDATE OF ea');
    expect(sql).toContain('FOR UPDATE OF aap');
    expect(sql).toContain('COALESCE(public.attempt_audio_plays.play_count, 0) + 1');
    expect(sql).toContain('ALTER FUNCTION public.start_audio_play(uuid, uuid, varchar) OWNER TO shd_attempt_mgr;');
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.start_audio_play(uuid, uuid, varchar) FROM PUBLIC;');

    // 5. Revoke CREATE ON SCHEMA public from shd_analytics_owner while keeping USAGE
    expect(sql).toContain('REVOKE CREATE ON SCHEMA public FROM "shd_analytics_owner";');
    expect(sql).toContain('GRANT USAGE ON SCHEMA public TO "shd_analytics_owner";');

    // 6. Rollback script cleanly reverses 0045
    expect(rollbackSql).toContain('DROP FUNCTION IF EXISTS public.check_learner_career_consent_eligibility(varchar, uuid, uuid);');
    expect(rollbackSql).toContain('GRANT USAGE, CREATE ON SCHEMA public TO "shd_analytics_owner";');
    expect(rollbackSql).toContain(`DELETE FROM "__shd_migrations" WHERE "name" = '0045_p2_db_hotfixes.sql';`);

    // 7. Backend LeadGate service no longer queries raw learners/guardians tables directly
    expect(leadGateCode).toContain('check_learner_career_consent_eligibility');
    expect(leadGateCode).not.toMatch(/FROM\s+learners\b/iu);
    expect(leadGateCode).not.toMatch(/FROM\s+guardians\b/iu);
  });
});
