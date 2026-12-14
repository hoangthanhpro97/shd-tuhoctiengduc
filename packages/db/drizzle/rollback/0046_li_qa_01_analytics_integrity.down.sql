-- Rollback script for Migration 0046_li_qa_01_analytics_integrity.sql
-- Đưa learning_events và v_staff_learning_event_analytics trở về đúng trạng thái cuối Migration 0045
-- trên môi trường kiểm thử cô lập, giữ nguyên quyền shd_analytics_owner (0 quyền CREATE sau khi hoàn tất).

-- Tạm cấp CREATE cho shd_analytics_owner trong transaction rollback để ALTER VIEW OWNER sau khi DROP/CREATE view 0044
GRANT CREATE ON SCHEMA public TO "shd_analytics_owner";

DROP VIEW IF EXISTS "v_staff_learning_event_analytics";
DROP INDEX IF EXISTS "idx_learning_events_origin_created";

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'shd_analytics_owner')
     AND EXISTS (
       SELECT 1
       FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'learning_events'
         AND column_name = 'event_id'
     ) THEN
    REVOKE SELECT ("event_id") ON TABLE "learning_events" FROM "shd_analytics_owner";
  END IF;
END $$;

ALTER TABLE "learning_events" DROP CONSTRAINT IF EXISTS "uq_learning_events_event_id";
ALTER TABLE "learning_events" DROP COLUMN IF EXISTS "event_id";

-- Khôi phục nguyên bản View `v_staff_learning_event_analytics` từ Migration 0044
CREATE VIEW "v_staff_learning_event_analytics" WITH (security_barrier = true) AS
SELECT
  le.id,
  le.attempt_id,
  le.visitor_id,
  le.event_name,
  le.created_at,
  NULLIF(left(COALESCE(le.event_payload->>'module', ''), 64), '') AS module_key,
  NULLIF(left(COALESCE(le.event_payload->>'lessonType', ''), 32), '') AS lesson_type,
  NULLIF(left(COALESCE(le.event_payload->>'skill', ''), 32), '') AS skill_code,
  NULLIF(left(COALESCE(le.event_payload->>'examSlug', le.event_payload->>'slug', ''), 128), '') AS exam_slug,
  CASE
    WHEN (le.event_payload->>'durationSec') ~ '^[0-9]{1,7}(\.[0-9]{1,2})?$'
      THEN (le.event_payload->>'durationSec')::numeric(10, 2)
    ELSE NULL
  END AS duration_sec
FROM learning_events le;

ALTER VIEW "v_staff_learning_event_analytics" OWNER TO "shd_analytics_owner";
REVOKE ALL ON TABLE "v_staff_learning_event_analytics" FROM PUBLIC, "shd_app", "shd_worker";
GRANT SELECT ON TABLE "v_staff_learning_event_analytics" TO "shd_staff_api", "shd_readonly";

-- Thu hồi lại CREATE ON SCHEMA public theo bất biến 0045
REVOKE CREATE ON SCHEMA public FROM "shd_analytics_owner";

DELETE FROM "__shd_migrations" WHERE "name" = '0046_li_qa_01_analytics_integrity.sql';
