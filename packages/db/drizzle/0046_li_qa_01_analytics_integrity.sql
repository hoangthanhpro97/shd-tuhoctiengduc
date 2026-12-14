-- Migration: 0046_li_qa_01_analytics_integrity.sql
-- LI-QA-01:
--   1. P0 — Bổ sung cột `event_id` (varchar 64) + ràng buộc UNIQUE `uq_learning_events_event_id`
--      để chống ghi trùng bền vững ở tầng DB (`ON CONFLICT DO NOTHING`) trên Vercel Serverless.
--   2. P0 — Nâng cấp view `v_staff_learning_event_analytics` xuất cột `data_origin`
--      (allowlist: production | demo | test | legacy_unclassified; bản ghi cũ không có nhãn -> legacy_unclassified),
--      bảo toàn owner `shd_analytics_owner`, `security_barrier = true`, tuyệt đối không lộ raw `event_payload`.
--   3. P1 — Xuất `session_id`, `lesson_run_id`, `event_id` trên `v_staff_learning_event_analytics`
--      phục vụ chuẩn hóa Số phiên học (idle > 30 phút) và Tỷ lệ hoàn thành bài học theo cặp started <-> completed.
-- Nguyên tắc: Additive-only + Privacy-by-Design; không sửa migrations 0000-0045.

-- 1. Cột event_id + ràng buộc UNIQUE bền vững + index lọc theo data_origin
ALTER TABLE "learning_events"
  ADD COLUMN IF NOT EXISTS "event_id" varchar(64);

--> statement-breakpoint

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'uq_learning_events_event_id'
      AND conrelid = 'public.learning_events'::regclass
  ) THEN
    ALTER TABLE "learning_events"
      ADD CONSTRAINT "uq_learning_events_event_id" UNIQUE ("event_id");
  END IF;
END $$;

--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "idx_learning_events_origin_created"
  ON "learning_events" (
    (
      CASE
        WHEN ("event_payload"->>'data_origin') IN ('production', 'demo', 'test')
          THEN ("event_payload"->>'data_origin')
        ELSE 'legacy_unclassified'
      END
    ),
    "created_at" DESC
  );

--> statement-breakpoint

-- 2. Cấp SELECT tối thiểu cho cột mới `event_id` tới owner của View phân tích (`shd_analytics_owner`)
GRANT SELECT ("event_id") ON TABLE "learning_events" TO "shd_analytics_owner";

--> statement-breakpoint

-- 3. Nâng cấp `v_staff_learning_event_analytics` (giữ nguyên 10 cột 0044 + nối 4 cột chuẩn hóa cuối View)
--    Không động tới `CREATE ON SCHEMA public` của `shd_analytics_owner` (vẫn bị thu hồi theo 0045).
CREATE OR REPLACE VIEW "v_staff_learning_event_analytics" WITH (security_barrier = true) AS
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
  END AS duration_sec,
  CASE
    WHEN (le.event_payload->>'data_origin') IN ('production', 'demo', 'test')
      THEN (le.event_payload->>'data_origin')
    ELSE 'legacy_unclassified'
  END AS data_origin,
  CASE
    WHEN (le.event_payload->>'sessionId') ~ '^[a-zA-Z0-9._:-]{1,64}$'
      THEN (le.event_payload->>'sessionId')
    ELSE NULL
  END AS session_id,
  CASE
    WHEN (le.event_payload->>'lessonRunId') ~ '^[a-zA-Z0-9._:-]{1,64}$'
      THEN (le.event_payload->>'lessonRunId')
    ELSE NULL
  END AS lesson_run_id,
  COALESCE(
    le.event_id,
    CASE
      WHEN (le.event_payload->>'eventId') ~ '^[a-zA-Z0-9._:-]{1,64}$'
        THEN (le.event_payload->>'eventId')
      ELSE NULL
    END
  ) AS event_id
FROM learning_events le;

--> statement-breakpoint

-- 4. Bảo toàn nghiêm ngặt phân quyền View (chỉ shd_staff_api và shd_readonly được SELECT)
REVOKE ALL ON TABLE "v_staff_learning_event_analytics" FROM PUBLIC, "shd_app", "shd_worker";
GRANT SELECT ON TABLE "v_staff_learning_event_analytics" TO "shd_staff_api", "shd_readonly";
