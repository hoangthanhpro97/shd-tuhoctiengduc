-- Migration: 0040_student_learning_goals_and_audit.sql
-- WP09 (M07.01-M07.04 Quan ly Hoc vien /students): Additive-only, non-destructive, 0 bang moi.
-- Bao toan 100% du lieu hien huu (31 de thi, 1678 cau hoi, 1678 answer_keys) va bat bien Zero-Direct-Write INV-34.

-- 1. Bo sung cot muc tieu hoc & ghi chu hoc thuat nullable tren learners (ho tro ca hoc vien chua gui Lead Gate)
ALTER TABLE "learners"
  ADD COLUMN IF NOT EXISTS "learning_goal_code" varchar(32) REFERENCES "learning_goals"("code") ON UPDATE CASCADE ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "target_level_code" varchar(16) REFERENCES "levels"("code") ON UPDATE CASCADE ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "academic_notes" text,
  ADD COLUMN IF NOT EXISTS "goal_updated_at" timestamptz,
  ADD COLUMN IF NOT EXISTS "goal_updated_by" varchar(160);

-- 2. Index phuc vu phan trang & lich su hoc vien M07.01-M07.03
CREATE INDEX IF NOT EXISTS "idx_learners_created_at_desc"
  ON "learners" ("created_at" DESC);

CREATE INDEX IF NOT EXISTS "idx_exam_attempts_learner_started"
  ON "exam_attempts" ("learner_id", "started_at" DESC)
  WHERE "learner_id" IS NOT NULL;

CREATE INDEX IF NOT EXISTS "idx_learning_events_visitor_created"
  ON "learning_events" ("visitor_id", "created_at" DESC)
  WHERE "visitor_id" IS NOT NULL;

--> statement-breakpoint

-- 3. Ham SECURITY DEFINER cap nhat muc tieu hoc vien ma KHONG cap UPDATE truc tiep tren learners (bao toan INV-34)
CREATE OR REPLACE FUNCTION update_learner_learning_goal(
  p_learner_id uuid,
  p_learning_goal_code varchar(32) DEFAULT NULL,
  p_target_level_code varchar(16) DEFAULT NULL,
  p_academic_notes text DEFAULT NULL,
  p_updated_by varchar(160) DEFAULT 'admin@shd.edu.vn'
) RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_goal_id uuid;
  v_updated_at timestamptz := clock_timestamp();
BEGIN
  IF NOT EXISTS (SELECT 1 FROM learners WHERE id = p_learner_id) THEN
    RAISE EXCEPTION 'NOT_FOUND: Học viên không tồn tại' USING ERRCODE = 'P0002';
  END IF;

  IF p_learning_goal_code IS NOT NULL THEN
    SELECT id INTO v_goal_id FROM learning_goals WHERE code = p_learning_goal_code LIMIT 1;
    IF v_goal_id IS NULL THEN
      RAISE EXCEPTION 'INVALID_ARGUMENT: Mã mục tiêu học tập không hợp lệ (%)' , p_learning_goal_code USING ERRCODE = '22000';
    END IF;
  END IF;

  IF p_target_level_code IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM levels WHERE code = p_target_level_code) THEN
      RAISE EXCEPTION 'INVALID_ARGUMENT: Trình độ mục tiêu không hợp lệ (%)' , p_target_level_code USING ERRCODE = '22000';
    END IF;
  END IF;

  UPDATE learners
  SET
    learning_goal_code = p_learning_goal_code,
    target_level_code = p_target_level_code,
    academic_notes = p_academic_notes,
    goal_updated_at = v_updated_at,
    goal_updated_by = COALESCE(NULLIF(btrim(p_updated_by), ''), 'admin@shd.edu.vn')
  WHERE id = p_learner_id;

  IF v_goal_id IS NOT NULL THEN
    UPDATE leads
    SET learning_goal_id = v_goal_id
    WHERE learner_id = p_learner_id;
  END IF;

  RETURN v_updated_at;
END;
$$;

ALTER FUNCTION update_learner_learning_goal(uuid, varchar, varchar, text, varchar) OWNER TO shd_auth_admin;
REVOKE ALL ON FUNCTION update_learner_learning_goal(uuid, varchar, varchar, text, varchar) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION update_learner_learning_goal(uuid, varchar, varchar, text, varchar) TO shd_staff_api;

--> statement-breakpoint

-- 4. Mo rong danh sach action audit cho M07 (/students)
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
      'VIEW_STUDENT_DETAIL',
      'UPDATE_LEARNER_GOAL',
      'CREATE_GIFT_CODE',
      'UPDATE_GIFT_CODE'
    )
  );
