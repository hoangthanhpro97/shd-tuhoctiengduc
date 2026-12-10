import fs from 'node:fs';
import path from 'node:path';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = process.cwd().replace(/\\/g, '/').endsWith('packages/db')
  ? resolve(process.cwd(), '../..')
  : process.cwd();

const MIGRATION_0044_PATH = path.join(
  repoRoot,
  'packages/db/drizzle/0044_p2_db_security_views.sql',
);
const ROLLBACK_0044_PATH = path.join(
  repoRoot,
  'packages/db/drizzle/rollback/0044_p2_db_security_views.down.sql',
);

const P2_ANALYTICS_VIEWS = [
  'v_staff_visitor_analytics',
  'v_staff_learning_event_analytics',
  'v_staff_audio_usage_summary',
  'v_staff_entitlement_summary',
  'v_staff_audit_summary',
  'v_staff_crm_event_summary',
] as const;

const RAW_RESTRICTED_TABLES = [
  'visitors',
  'learning_events',
  'attempt_audio_plays',
  'attempt_entitlements',
  'audit_logs',
  'crm_inbound_events',
] as const;

describe('P2-DB-VIEWS Migration 0044 static security & least-privilege invariants', () => {
  it('defines all 6 security_barrier views without SELECT * and sets shd_analytics_owner as least-privilege view owner', () => {
    expect(fs.existsSync(MIGRATION_0044_PATH)).toBe(true);
    expect(fs.existsSync(ROLLBACK_0044_PATH)).toBe(true);

    const sql = fs.readFileSync(MIGRATION_0044_PATH, 'utf8');
    const sqlStatementsOnly = sql.replace(/--[^\n]*/gu, '');
    const rollbackSql = fs.readFileSync(ROLLBACK_0044_PATH, 'utf8');

    // Never allow SELECT * inside executable Migration 0044 statements
    expect(sqlStatementsOnly).not.toMatch(/\bSELECT\s+\*/iu);

    // Least-privilege dedicated view owner (zero write privileges, non-superuser, nobypassrls)
    expect(sql).toContain(
      'CREATE ROLE "shd_analytics_owner" NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS',
    );
    expect(sql).not.toMatch(/GRANT\s+(?:ALL|INSERT|UPDATE|DELETE|TRUNCATE)\s+ON\s+TABLE[^;]*shd_analytics_owner/iu);

    // Explicitly revoke direct SELECT/writes from shd_staff_api, shd_readonly & PUBLIC on all 6 sensitive tables
    // while preserving legitimate business grants for shd_app (learning_events INSERT / visitors SELECT) & shd_worker (crm_inbound_events)
    expect(sql).toMatch(/REVOKE\s+ALL\s+ON\s+TABLE[\s\S]*?FROM\s+PUBLIC,\s*"shd_staff_api",\s*"shd_readonly"/iu);
    expect(sql).toContain('REVOKE SELECT, UPDATE, DELETE, TRUNCATE ON TABLE "learning_events" FROM "shd_app";');
    expect(sql).toContain('REVOKE DELETE, TRUNCATE ON TABLE "crm_inbound_events" FROM "shd_worker";');
    for (const rawTable of RAW_RESTRICTED_TABLES) {
      expect(sql).toContain(`"${rawTable}"`);
      expect(sql).not.toMatch(
        new RegExp(`GRANT\\s+SELECT\\s+ON\\s+TABLE\\s+"?${rawTable}"?\\s+TO\\s+"?(?:shd_staff_api|shd_readonly|PUBLIC)`, 'iu'),
      );
    }

    // Validate each of the 6 views individually
    for (const viewName of P2_ANALYTICS_VIEWS) {
      const viewRegex = new RegExp(
        `CREATE\\s+OR\\s+REPLACE\\s+VIEW\\s+"${viewName}"\\s+WITH\\s+\\(security_barrier\\s*=\\s*true\\)\\s+AS\\s+SELECT([\\s\\S]*?)FROM\\s+`,
        'iu',
      );
      const match = viewRegex.exec(sql);
      expect(match, `Missing security_barrier view definition for ${viewName}`).not.toBeNull();

      const projection = match![1] ?? '';
      // Sensitive/PII/hash/raw-JSONB columns must never be projected out of any view
      expect(projection).not.toMatch(/\bvisitor_token_hash\b/u);
      expect(projection).not.toMatch(/\buser_agent\b/u);
      expect(projection).not.toMatch(/\bip_hash\b/u);
      expect(projection).not.toMatch(/\bcurrent_session_token_hash\b/u);
      expect(projection).not.toMatch(/\bal\.details\b|\bdetails\b/u);
      expect(projection).not.toMatch(/\bsu\.email\b|\bsu\.full_name\b|\bpassword_hash\b/u);
      expect(projection).not.toMatch(/\bphone_hash\b|\bphone_encrypted\b/u);
      // Never project raw open JSONB objects directly
      expect(projection).not.toMatch(/,\s*(?:le\.event_payload|cie\.payload)\s*(?:,|$)/iu);

      expect(sql).toContain(`ALTER VIEW "${viewName}" OWNER TO "shd_analytics_owner";`);
      expect(sql).toContain(
        `REVOKE ALL ON TABLE "${viewName}" FROM PUBLIC, "shd_app", "shd_worker";`,
      );
      expect(sql).toContain(`GRANT SELECT ON TABLE "${viewName}" TO "shd_staff_api", "shd_readonly";`);

      // Rollback cleanly drops all 6 views
      expect(rollbackSql).toContain(`DROP VIEW IF EXISTS "${viewName}";`);
    }
    expect(rollbackSql).toContain('TO "shd_readonly";');
  });

  it('keeps scripts/check-drift.mjs synchronized with 11 baseline views and 6 P2 analytics views (17 total)', async () => {
    const driftPath = resolve(repoRoot, 'scripts/check-drift.mjs');
    const driftMod = (await import(/* @vite-ignore */ driftPath)) as {
      BASELINE_VIEWS: string[];
      P2_ANALYTICS_VIEWS: string[];
      EXPECTED_VIEWS: string[];
      P2_SENSITIVE_SOURCE_TABLES: string[];
    };
    expect(driftMod.BASELINE_VIEWS).toHaveLength(11);
    expect(driftMod.P2_ANALYTICS_VIEWS).toHaveLength(6);
    expect(driftMod.EXPECTED_VIEWS).toHaveLength(17);
    expect(driftMod.P2_SENSITIVE_SOURCE_TABLES).toEqual([...RAW_RESTRICTED_TABLES]);
  });
});
