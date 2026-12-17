import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { adminAuditLogs, leads, marketingCostLedger, visitors } from '../src/schema/tables';

const migration0047Sql = readFileSync(
  resolve(__dirname, '../drizzle/0047_li_biz_01b_attribution_cost_pql.sql'),
  'utf8'
);

const rollback0047Sql = readFileSync(
  resolve(__dirname, '../drizzle/rollback/0047_li_biz_01b_attribution_cost_pql.down.sql'),
  'utf8'
);

describe('LI-BIZ-01B Migration 0047 — Attribution Dual-Touch, Cost Ledger & Security Barrier Views', () => {
  it('extends Drizzle schema for visitors, leads, adminAuditLogs and defines marketingCostLedger', () => {
    expect(visitors.firstUtmCampaign).toBeDefined();
    expect(visitors.lastUtmCampaign).toBeDefined();
    expect(visitors.triggerContentSlug).toBeDefined();
    expect(visitors.channelGroup).toBeDefined();
    expect(visitors.deviceType).toBeDefined();
    expect(visitors.dataOrigin).toBeDefined();

    expect(leads.firstUtmCampaign).toBeDefined();
    expect(leads.lastUtmCampaign).toBeDefined();
    expect(leads.triggerContentSlug).toBeDefined();
    expect(leads.channelGroup).toBeDefined();
    expect(leads.deviceType).toBeDefined();
    expect(leads.dataOrigin).toBeDefined();

    expect(marketingCostLedger.periodMonth).toBeDefined();
    expect(marketingCostLedger.costCategory).toBeDefined();
    expect(marketingCostLedger.amountVnd).toBeDefined();
    expect(marketingCostLedger.dataOrigin).toBeDefined();
    expect(adminAuditLogs.action).toBeDefined();
  });

  it('enforces INV-34 on marketing_cost_ledger (shd_ledger_admin owner, zero direct write for shd_app/shd_staff_api)', () => {
    expect(migration0047Sql).toContain('CREATE TABLE IF NOT EXISTS "marketing_cost_ledger"');
    expect(migration0047Sql).toContain('ALTER TABLE "marketing_cost_ledger" OWNER TO "shd_ledger_admin"');
    expect(migration0047Sql).toContain(
      'REVOKE ALL ON TABLE "marketing_cost_ledger" FROM PUBLIC, "shd_app", "shd_worker", "shd_staff_api", "shd_readonly"'
    );
    expect(migration0047Sql).toContain('GRANT SELECT ON TABLE "marketing_cost_ledger" TO "shd_staff_api", "shd_readonly"');
    expect(migration0047Sql).toContain('CREATE OR REPLACE FUNCTION public.upsert_marketing_cost_entry');
    expect(migration0047Sql).toContain('OWNER TO "shd_ledger_admin"');
    expect(migration0047Sql).toContain('CREATE OR REPLACE FUNCTION public.delete_marketing_cost_entry');
  });

  it('extends v_staff_visitor_analytics and v_staff_learning_event_analytics without exposing raw event_payload or PII', () => {
    const viewSection = migration0047Sql.slice(
      migration0047Sql.indexOf('CREATE OR REPLACE VIEW "v_staff_visitor_analytics"'),
      migration0047Sql.indexOf('CREATE OR REPLACE FUNCTION public.record_visitor_attribution')
    );
    expect(viewSection).toContain('CREATE OR REPLACE VIEW "v_staff_visitor_analytics" WITH (security_barrier = true)');
    expect(viewSection).toContain('CREATE OR REPLACE VIEW "v_staff_learning_event_analytics" WITH (security_barrier = true)');
    expect(viewSection).not.toMatch(/le\.event_payload\s+AS\s+event_payload/i);
    expect(viewSection).not.toMatch(/\bv\.ip_hash\b/);
    expect(viewSection).not.toMatch(/\bv\.visitor_token_hash\b/);
    expect(viewSection).not.toMatch(/\bv\.user_agent\b/);
    expect(viewSection).toContain('GRANT SELECT ON TABLE "v_staff_visitor_analytics" TO "shd_staff_api", "shd_readonly"');
    expect(viewSection).toContain('GRANT SELECT ON TABLE "v_staff_learning_event_analytics" TO "shd_staff_api", "shd_readonly"');
  });

  it('provides clean rollback 0047 -> 0046 restoring views, functions, constraints, and migration record', () => {
    expect(rollback0047Sql).toContain('DROP FUNCTION IF EXISTS public.delete_marketing_cost_entry');
    expect(rollback0047Sql).toContain('DROP FUNCTION IF EXISTS public.upsert_marketing_cost_entry');
    expect(rollback0047Sql).toContain('DROP FUNCTION IF EXISTS public.record_lead_attribution');
    expect(rollback0047Sql).toContain('DROP FUNCTION IF EXISTS public.record_visitor_attribution');
    expect(rollback0047Sql).toContain('REVOKE CREATE ON SCHEMA public FROM "shd_analytics_owner"');
    expect(rollback0047Sql).toContain('DROP TABLE IF EXISTS "marketing_cost_ledger"');
    expect(rollback0047Sql).toContain('DELETE FROM "__shd_migrations" WHERE');
  });
});
