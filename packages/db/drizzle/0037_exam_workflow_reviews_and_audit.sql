-- Migration: 0037_exam_workflow_reviews_and_audit.sql
-- WP07 (M03 Ngan hang De & Versioning + M04 Kiem duyet 4 buoc): Additive-only, non-destructive.
-- Khong tao bang moi; bao toan 100% du lieu hien huu (31 de thi, 1678 cau hoi, 1678 answer_keys).

-- 1. Mo rong content_reviews de ho tro kiem duyet ban nhap CMS (truoc khi co exam_version)
ALTER TABLE "content_reviews"
  ADD COLUMN IF NOT EXISTS "draft_id" uuid REFERENCES "admin_exam_drafts"("id") ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS "reviewer_email" varchar(160);

ALTER TABLE "content_reviews"
  ALTER COLUMN "version_id" DROP NOT NULL;

ALTER TABLE "content_reviews"
  DROP CONSTRAINT IF EXISTS "chk_content_reviews_target";

ALTER TABLE "content_reviews"
  ADD CONSTRAINT "chk_content_reviews_target"
  CHECK ("version_id" IS NOT NULL OR "draft_id" IS NOT NULL);

ALTER TABLE "content_reviews"
  DROP CONSTRAINT IF EXISTS "chk_content_reviews_teacher";

ALTER TABLE "content_reviews"
  ADD CONSTRAINT "chk_content_reviews_teacher"
  CHECK (
    ("reviewer_type" = 'teacher' AND ("reviewer_id" IS NOT NULL OR "reviewer_email" IS NOT NULL))
    OR ("reviewer_type" = 'ai')
  );

CREATE INDEX IF NOT EXISTS "idx_content_reviews_draft_created"
  ON "content_reviews" ("draft_id", "created_at" DESC);

CREATE INDEX IF NOT EXISTS "idx_content_reviews_version_created"
  ON "content_reviews" ("version_id", "created_at" DESC);

--> statement-breakpoint

-- 2. Mo rong admin_audit_logs action cho reject draft, rollback version va unpublish version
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
      'STAFF_LOGOUT',
      'CREATE_STAFF_USER',
      'UPDATE_STAFF_USER',
      'REVOKE_STAFF_SESSIONS',
      'PRESIGN_MEDIA_UPLOAD',
      'CONFIRM_MEDIA_UPLOAD',
      'DELETE_MEDIA_ASSET',
      'MARK_MEDIA_MISSING',
      'CREATE_CATALOG_ITEM',
      'UPDATE_CATALOG_ITEM',
      'DELETE_CATALOG_ITEM',
      'TAG_EXAM_TOPICS',
      'CREATE_EXAM_DRAFT',
      'UPDATE_EXAM_DRAFT',
      'DELETE_EXAM_DRAFT',
      'AI_CHECK_EXAM_DRAFT',
      'APPROVE_EXAM_DRAFT',
      'REJECT_EXAM_DRAFT',
      'PUBLISH_EXAM_DRAFT',
      'ROLLBACK_EXAM_VERSION',
      'UNPUBLISH_EXAM_VERSION',
      'CREATE_GIFT_CODE',
      'UPDATE_GIFT_CODE'
    )
  );

--> statement-breakpoint

-- 3. Cap quyen ghi content_reviews cho role shd_staff_api (least-privilege)
GRANT SELECT, INSERT ON TABLE "content_reviews" TO shd_staff_api;
GRANT SELECT ON TABLE "content_reviews" TO shd_readonly;
