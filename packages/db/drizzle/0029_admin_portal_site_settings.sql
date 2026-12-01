-- Migration: 0029_admin_portal_site_settings.sql
-- Bảng phục vụ ứng dụng quản trị độc lập apps/admin và cấu hình banner động apps/web

CREATE TABLE IF NOT EXISTS "site_settings" (
  "key" varchar(100) PRIMARY KEY,
  "value" jsonb NOT NULL,
  "is_active" boolean NOT NULL DEFAULT true,
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  "updated_by" varchar(120)
);

CREATE TABLE IF NOT EXISTS "admin_audit_logs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "actor_email" varchar(160) NOT NULL,
  "actor_role" varchar(40) NOT NULL,
  "action" varchar(80) NOT NULL,
  "target_type" varchar(60) NOT NULL,
  "target_id" varchar(120) NOT NULL,
  "metadata" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "chk_admin_audit_logs_role"
    CHECK ("actor_role" IN ('super_admin', 'teacher', 'consultant', 'system')),
  CONSTRAINT "chk_admin_audit_logs_action"
    CHECK ("action" IN ('VIEW_LEAD_PHONE', 'SYNC_LEAD_CRM', 'UPDATE_SITE_SETTING', 'ADMIN_LOGIN'))
);

CREATE INDEX IF NOT EXISTS "idx_admin_audit_logs_created_at"
  ON "admin_audit_logs" ("created_at" DESC);

CREATE TABLE IF NOT EXISTS "admin_demo_leads" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "full_name" varchar(160) NOT NULL,
  "email" varchar(160),
  "phone_masked" varchar(40) NOT NULL,
  "phone_plain" varchar(40) NOT NULL,
  "audience_type" varchar(40) NOT NULL,
  "guardian_status" varchar(40) NOT NULL DEFAULT 'not_required',
  "target_program" varchar(120) NOT NULL,
  "exam_slug" varchar(120) NOT NULL,
  "lesen_score" numeric(5, 2),
  "hoeren_score" numeric(5, 2),
  "lead_tier" varchar(24) NOT NULL DEFAULT 'warm',
  "crm_sync_status" varchar(24) NOT NULL DEFAULT 'pending',
  "crm_synced_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "chk_admin_demo_leads_audience_type"
    CHECK ("audience_type" IN ('student_under18', 'university', 'worker')),
  CONSTRAINT "chk_admin_demo_leads_guardian_status"
    CHECK ("guardian_status" IN ('not_required', 'pending', 'approved')),
  CONSTRAINT "chk_admin_demo_leads_lead_tier"
    CHECK ("lead_tier" IN ('hot', 'warm', 'nurture')),
  CONSTRAINT "chk_admin_demo_leads_crm_sync_status"
    CHECK ("crm_sync_status" IN ('pending', 'synced'))
);

CREATE INDEX IF NOT EXISTS "idx_admin_demo_leads_tier_crm"
  ON "admin_demo_leads" ("lead_tier", "crm_sync_status", "created_at" DESC);

ALTER TABLE "site_settings" OWNER TO shd_privacy_admin;
ALTER TABLE "admin_audit_logs" OWNER TO shd_privacy_admin;
ALTER TABLE "admin_demo_leads" OWNER TO shd_auth_admin;

REVOKE ALL ON TABLE "site_settings", "admin_audit_logs", "admin_demo_leads" FROM PUBLIC;

GRANT SELECT ON TABLE "site_settings" TO shd_app, shd_staff_api, shd_readonly;
GRANT INSERT, UPDATE ON TABLE "site_settings" TO shd_staff_api;

GRANT SELECT, INSERT ON TABLE "admin_audit_logs" TO shd_staff_api;
GRANT SELECT ON TABLE "admin_audit_logs" TO shd_readonly;

GRANT SELECT, INSERT, UPDATE ON TABLE "admin_demo_leads" TO shd_staff_api;
GRANT SELECT ON TABLE "admin_demo_leads" TO shd_readonly;
