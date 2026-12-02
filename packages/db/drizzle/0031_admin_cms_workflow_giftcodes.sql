-- Migration: 0031_admin_cms_workflow_giftcodes.sql
-- Bổ sung bảng admin_exam_drafts (CMS soạn thảo & duyệt đề 4 bước), bảng gift_codes và mở rộng audit log cho apps/admin Đợt 2

CREATE TABLE IF NOT EXISTS "admin_exam_drafts" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "exam_code" varchar(120) NOT NULL UNIQUE,
  "slug" varchar(140) NOT NULL UNIQUE,
  "title" varchar(240) NOT NULL,
  "cefr_level" varchar(10) NOT NULL,
  "provider_format" varchar(30) NOT NULL,
  "workflow_status" varchar(30) NOT NULL DEFAULT 'draft',
  "payload" jsonb NOT NULL,
  "seo_public_question_orders" jsonb NOT NULL DEFAULT '[1, 2]'::jsonb,
  "ai_check_report" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "review_notes" text,
  "published_exam_id" uuid REFERENCES "exams"("id") ON DELETE SET NULL,
  "published_version_id" uuid REFERENCES "exam_versions"("id") ON DELETE SET NULL,
  "created_by" varchar(160) NOT NULL,
  "updated_by" varchar(160) NOT NULL,
  "approved_by" varchar(160),
  "published_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "chk_admin_exam_drafts_cefr_level"
    CHECK ("cefr_level" IN ('A1', 'A2', 'B1', 'B2')),
  CONSTRAINT "chk_admin_exam_drafts_provider_format"
    CHECK ("provider_format" IN ('ÖSD', 'Goethe', 'TELC')),
  CONSTRAINT "chk_admin_exam_drafts_workflow_status"
    CHECK ("workflow_status" IN ('draft', 'ai_checked', 'teacher_approved', 'published'))
);

CREATE INDEX IF NOT EXISTS "idx_admin_exam_drafts_status_updated"
  ON "admin_exam_drafts" ("workflow_status", "updated_at" DESC);

CREATE TABLE IF NOT EXISTS "gift_codes" (
  "code" varchar(50) PRIMARY KEY,
  "description" varchar(240) NOT NULL DEFAULT '',
  "days_granted" integer NOT NULL CHECK ("days_granted" > 0),
  "max_uses" integer NOT NULL DEFAULT 100 CHECK ("max_uses" > 0),
  "used_count" integer NOT NULL DEFAULT 0 CHECK ("used_count" >= 0),
  "expires_at" timestamptz,
  "is_active" boolean NOT NULL DEFAULT true,
  "created_by" varchar(160) NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "chk_gift_codes_uppercase"
    CHECK ("code" = upper(btrim("code")) AND length("code") >= 3)
);

CREATE INDEX IF NOT EXISTS "idx_gift_codes_active_expires"
  ON "gift_codes" ("is_active", "expires_at");

-- Mở rộng danh sách action hợp lệ của admin_audit_logs cho CMS Đề thi, Upload R2 và Gift Codes
ALTER TABLE "admin_audit_logs"
  DROP CONSTRAINT IF EXISTS "chk_admin_audit_logs_action";

ALTER TABLE "admin_audit_logs"
  ADD CONSTRAINT "chk_admin_audit_logs_action"
  CHECK (
    "action" IN (
      'VIEW_LEAD_PHONE',
      'SYNC_LEAD_CRM',
      'UPDATE_SITE_SETTING',
      'ADMIN_LOGIN',
      'PRESIGN_MEDIA_UPLOAD',
      'CREATE_EXAM_DRAFT',
      'UPDATE_EXAM_DRAFT',
      'DELETE_EXAM_DRAFT',
      'AI_CHECK_EXAM_DRAFT',
      'APPROVE_EXAM_DRAFT',
      'PUBLISH_EXAM_DRAFT',
      'CREATE_GIFT_CODE',
      'UPDATE_GIFT_CODE'
    )
  );

-- Phân quyền sở hữu & least-privilege cho cả chế độ tách role và Neon single DATABASE_URL
ALTER TABLE "admin_exam_drafts" OWNER TO shd_exam_admin;
ALTER TABLE "gift_codes" OWNER TO shd_privacy_admin;

REVOKE ALL ON TABLE "admin_exam_drafts", "gift_codes" FROM PUBLIC;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "admin_exam_drafts" TO shd_staff_api;
GRANT SELECT ON TABLE "admin_exam_drafts" TO shd_readonly;

GRANT SELECT, INSERT, UPDATE ON TABLE "gift_codes" TO shd_staff_api;
GRANT SELECT ON TABLE "gift_codes" TO shd_readonly;
GRANT SELECT, UPDATE (used_count, updated_at) ON TABLE "gift_codes" TO shd_app;

-- Cho phép role quản trị (shd_staff_api) xuất bản đề từ CMS vào các bảng đề thi chính thức
GRANT SELECT, INSERT, UPDATE ON TABLE
  tracks,
  exam_standards,
  levels,
  skills,
  exams,
  exam_versions,
  sections,
  assets,
  stimuli,
  question_types,
  questions,
  question_options,
  answer_keys,
  explanations
TO shd_staff_api;
