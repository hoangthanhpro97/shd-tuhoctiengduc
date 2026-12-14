import fs from 'node:fs';
import path from 'node:path';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = process.cwd().replace(/\\/g, '/').endsWith('packages/db')
  ? resolve(process.cwd(), '../..')
  : process.cwd();

const MIGRATION_0046_PATH = path.join(
  repoRoot,
  'packages/db/drizzle/0046_li_qa_01_analytics_integrity.sql',
);
const ROLLBACK_0046_PATH = path.join(
  repoRoot,
  'packages/db/drizzle/rollback/0046_li_qa_01_analytics_integrity.down.sql',
);

describe('LI-QA-01 Migration 0046 static security, dedupe & data_origin invariants', () => {
  it('defines durable event_id UNIQUE dedupe and exposes data_origin/session_id/lesson_run_id/event_id safely without raw event_payload', () => {
    expect(fs.existsSync(MIGRATION_0046_PATH)).toBe(true);
    expect(fs.existsSync(ROLLBACK_0046_PATH)).toBe(true);

    const sql = fs.readFileSync(MIGRATION_0046_PATH, 'utf8');
    const sqlStatementsOnly = sql.replace(/--[^\n]*/gu, '');
    const rollbackSql = fs.readFileSync(ROLLBACK_0046_PATH, 'utf8');

    expect(sqlStatementsOnly).not.toMatch(/\bSELECT\s+\*/iu);
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS "event_id" varchar(64)');
    expect(sql).toContain('ADD CONSTRAINT "uq_learning_events_event_id" UNIQUE ("event_id")');
    expect(sql).toContain(`GRANT SELECT ("event_id") ON TABLE "learning_events" TO "shd_analytics_owner";`);
    expect(sql).toContain(`WHEN (le.event_payload->>'data_origin') IN ('production', 'demo', 'test')`);
    expect(sql).toContain(`ELSE 'legacy_unclassified'`);
    expect(sql).toContain('AS data_origin');
    expect(sql).toContain('AS session_id');
    expect(sql).toContain('AS lesson_run_id');
    expect(sql).toContain('AS event_id');
    expect(sql).toContain('REVOKE ALL ON TABLE "v_staff_learning_event_analytics" FROM PUBLIC, "shd_app", "shd_worker";');
    expect(sql).toContain('GRANT SELECT ON TABLE "v_staff_learning_event_analytics" TO "shd_staff_api", "shd_readonly";');

    // View must not project raw open event_payload JSONB column
    const viewMatch = /CREATE\s+OR\s+REPLACE\s+VIEW\s+"v_staff_learning_event_analytics"[\s\S]*?AS\s+SELECT([\s\S]*?)FROM\s+learning_events/iu.exec(
      sqlStatementsOnly,
    );
    expect(viewMatch).not.toBeNull();
    expect(viewMatch![1]).not.toMatch(/,\s*le\.event_payload\s*(?:,|$)/iu);

    // Rollback must cleanly restore 0044 view, preserve shd_analytics_owner least-privilege, and remove migration record
    expect(rollbackSql).toContain('DROP VIEW IF EXISTS "v_staff_learning_event_analytics";');
    expect(rollbackSql).toContain('DROP CONSTRAINT IF EXISTS "uq_learning_events_event_id";');
    expect(rollbackSql).toContain('DROP COLUMN IF EXISTS "event_id";');
    expect(rollbackSql).toContain('ALTER VIEW "v_staff_learning_event_analytics" OWNER TO "shd_analytics_owner";');
    expect(rollbackSql).toContain('REVOKE CREATE ON SCHEMA public FROM "shd_analytics_owner";');
    expect(rollbackSql).toContain(`DELETE FROM "__shd_migrations" WHERE "name" = '0046_li_qa_01_analytics_integrity.sql';`);
  });
});
