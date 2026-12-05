-- Migration: 0036_catalog_topics_and_media_integrity.sql
-- WP06 (M02 Master Catalog + M06 Kho Tai Nguyen R2): Additive-only, non-destructive.
-- Bao toan 100% du lieu hien huu (31 de thi, 1678 cau hoi, 1678 answer_keys).

-- 1. Mo rong bang danh muc M02 (levels, exam_standards, skills, question_types)
ALTER TABLE "levels"
  ADD COLUMN IF NOT EXISTS "is_active" boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "description" text,
  ADD COLUMN IF NOT EXISTS "updated_at" timestamptz NOT NULL DEFAULT now();

ALTER TABLE "exam_standards"
  ADD COLUMN IF NOT EXISTS "updated_at" timestamptz NOT NULL DEFAULT now();

ALTER TABLE "skills"
  ADD COLUMN IF NOT EXISTS "display_order" integer NOT NULL DEFAULT 10,
  ADD COLUMN IF NOT EXISTS "is_active" boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "description" text,
  ADD COLUMN IF NOT EXISTS "updated_at" timestamptz NOT NULL DEFAULT now();

ALTER TABLE "question_types"
  ADD COLUMN IF NOT EXISTS "is_active" boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "description" text,
  ADD COLUMN IF NOT EXISTS "updated_at" timestamptz NOT NULL DEFAULT now();

-- Dong bo thu tu ky nang chuan neu dang mac dinh
UPDATE "skills"
SET "display_order" = CASE "code"
  WHEN 'lesen' THEN 1
  WHEN 'hoeren' THEN 2
  WHEN 'schreiben' THEN 3
  WHEN 'sprechen' THEN 4
  WHEN 'diktat' THEN 5
  ELSE 10
END
WHERE "display_order" = 10;

--> statement-breakpoint

-- 2. Tao bang Chu de hoc tap (learning_topics) va gan the de thi (exam_topic_tags) cho M02.04
CREATE TABLE IF NOT EXISTS "learning_topics" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "code" varchar(64) NOT NULL UNIQUE,
  "slug" varchar(96) NOT NULL UNIQUE,
  "name" varchar(128) NOT NULL,
  "description" text,
  "display_order" integer NOT NULL DEFAULT 10,
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "exam_topic_tags" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "topic_id" uuid NOT NULL REFERENCES "learning_topics"("id") ON DELETE RESTRICT,
  "exam_id" uuid NOT NULL REFERENCES "exams"("id") ON DELETE CASCADE,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "uq_exam_topic_tags_topic_exam" UNIQUE ("topic_id", "exam_id")
);

CREATE INDEX IF NOT EXISTS "idx_exam_topic_tags_exam" ON "exam_topic_tags" ("exam_id");
CREATE INDEX IF NOT EXISTS "idx_exam_topic_tags_topic" ON "exam_topic_tags" ("topic_id");

--> statement-breakpoint

-- 3. Mo rong bang assets cho M06 (document_pdf, image_jpg, trang thai xac minh HeadObject & checksum)
ALTER TABLE "assets"
  DROP CONSTRAINT IF EXISTS "chk_assets_asset_type";

ALTER TABLE "assets"
  ADD CONSTRAINT "chk_assets_asset_type"
  CHECK ("asset_type" IN ('audio_mp3', 'image_png', 'image_webp', 'image_jpg', 'document_pdf'));

ALTER TABLE "assets"
  ADD COLUMN IF NOT EXISTS "upload_status" varchar(24) NOT NULL DEFAULT 'verified',
  ADD COLUMN IF NOT EXISTS "sha256_checksum" varchar(128),
  ADD COLUMN IF NOT EXISTS "uploaded_by" varchar(160),
  ADD COLUMN IF NOT EXISTS "original_filename" varchar(255),
  ADD COLUMN IF NOT EXISTS "verified_at" timestamptz,
  ADD COLUMN IF NOT EXISTS "updated_at" timestamptz NOT NULL DEFAULT now();

ALTER TABLE "assets"
  DROP CONSTRAINT IF EXISTS "chk_assets_upload_status";

ALTER TABLE "assets"
  ADD CONSTRAINT "chk_assets_upload_status"
  CHECK ("upload_status" IN ('pending', 'verified', 'missing', 'failed'));

CREATE INDEX IF NOT EXISTS "idx_assets_type_status"
  ON "assets" ("asset_type", "upload_status", "created_at" DESC);

--> statement-breakpoint

-- 4. Mo rong admin_audit_logs action cho Catalog M02 va Media Vault M06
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
      'PUBLISH_EXAM_DRAFT',
      'CREATE_GIFT_CODE',
      'UPDATE_GIFT_CODE'
    )
  );

--> statement-breakpoint

-- 5. Ownership & Least-Privilege Grants
ALTER TABLE "learning_topics" OWNER TO shd_exam_admin;
ALTER TABLE "exam_topic_tags" OWNER TO shd_exam_admin;

REVOKE ALL ON TABLE "learning_topics", "exam_topic_tags" FROM PUBLIC;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "learning_topics", "exam_topic_tags" TO shd_staff_api;
GRANT SELECT ON TABLE "learning_topics", "exam_topic_tags" TO shd_app, shd_readonly;
GRANT DELETE ON TABLE "levels", "exam_standards", "tracks", "skills", "question_types", "assets" TO shd_staff_api;
