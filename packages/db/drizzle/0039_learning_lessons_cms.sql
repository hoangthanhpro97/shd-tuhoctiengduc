-- Migration: 0039_learning_lessons_cms.sql
-- WP08 (M05.01-M05.05 Quan ly Bai hoc 4 ky nang, Diktat/Shadowing & Lo trinh CEFR): Additive-only, non-destructive.
-- Bao toan 100% du lieu hien huu (31 de thi, 1678 cau hoi, 1678 answer_keys) va bat bien Zero-Direct-Write INV-34.

-- 1. Dam bao cac ma level CEFR chuan ton tai truoc khi gan khoa ngoai tu learning_lessons
INSERT INTO "levels" ("code", "name", "rank_order", "is_active")
VALUES
  ('A1', 'CEFR A1', 1, true),
  ('A2', 'CEFR A2', 2, true),
  ('B1', 'CEFR B1', 3, true),
  ('B2', 'CEFR B2', 4, true)
ON CONFLICT ("code") DO NOTHING;

--> statement-breakpoint

-- 2. Tao bang learning_lessons (M05 CMS Bai hoc doc lap ngoai de thi)
CREATE TABLE IF NOT EXISTS "learning_lessons" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "slug" varchar(140) NOT NULL UNIQUE,
  "lesson_type" varchar(24) NOT NULL,
  "level_code" varchar(16) NOT NULL REFERENCES "levels"("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  "exam_standard_code" varchar(64),
  "title" varchar(240) NOT NULL,
  "summary" text NOT NULL DEFAULT '',
  "status" varchar(24) NOT NULL DEFAULT 'draft',
  "display_order" integer NOT NULL DEFAULT 10,
  "audio_asset_id" uuid REFERENCES "assets"("id") ON DELETE RESTRICT,
  "payload" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "created_by" varchar(160) NOT NULL,
  "updated_by" varchar(160) NOT NULL,
  "published_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "chk_learning_lessons_type"
    CHECK ("lesson_type" IN ('hoeren', 'lesen', 'schreiben', 'sprechen', 'diktat', 'shadowing')),
  CONSTRAINT "chk_learning_lessons_status"
    CHECK ("status" IN ('draft', 'published', 'archived'))
);

CREATE INDEX IF NOT EXISTS "idx_learning_lessons_type_level_status_order"
  ON "learning_lessons" ("lesson_type", "level_code", "status", "display_order" ASC, "updated_at" DESC);

CREATE INDEX IF NOT EXISTS "idx_learning_lessons_audio_asset"
  ON "learning_lessons" ("audio_asset_id")
  WHERE "audio_asset_id" IS NOT NULL;

--> statement-breakpoint

-- 3. Mo rong danh sach action audit cho M05 (/lessons)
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
      'CREATE_LESSON',
      'UPDATE_LESSON',
      'PUBLISH_LESSON',
      'ARCHIVE_LESSON',
      'REORDER_LESSONS',
      'CREATE_GIFT_CODE',
      'UPDATE_GIFT_CODE'
    )
  );

--> statement-breakpoint

-- 4. Ownership & Least-Privilege Grants (giu nguyen INV-34: shd_app chi SELECT bai published qua app)
ALTER TABLE "learning_lessons" OWNER TO shd_exam_admin;

REVOKE ALL ON TABLE "learning_lessons" FROM PUBLIC;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "learning_lessons" TO shd_staff_api;
GRANT SELECT ON TABLE "learning_lessons" TO shd_app, shd_readonly;
