-- Rollback script for Migration 0048_wp_web_01_student_hub_profile.sql
-- Đưa DB trở về đúng trạng thái cuối Migration 0047 trên môi trường kiểm thử cô lập,
-- bảo toàn INV-34, INV-40 và INV-01.

DROP FUNCTION IF EXISTS public.redeem_gift_code_for_visitor(varchar, varchar);
DROP FUNCTION IF EXISTS public.revoke_student_career_consent(varchar, text);
DROP FUNCTION IF EXISTS public.update_student_account_goal(
  varchar, varchar, varchar, varchar, varchar, date, varchar
);
DROP FUNCTION IF EXISTS public.get_student_account_profile(varchar);
DROP FUNCTION IF EXISTS public.get_student_learning_hub(varchar, varchar);

--> statement-breakpoint

REVOKE INSERT ON TABLE "data_requests", "audit_logs" FROM "shd_auth_admin";
REVOKE SELECT (id, attempt_id, visitor_id, event_name, event_payload, created_at)
  ON TABLE "learning_events" FROM "shd_auth_admin";
REVOKE SELECT ON TABLE
  "attempt_answers",
  "attempt_entitlements",
  "results",
  "result_section_scores",
  "exams",
  "exam_versions",
  "sections",
  "skills",
  "levels",
  "exam_standards",
  "questions",
  "gift_codes"
FROM "shd_auth_admin";
REVOKE UPDATE (
  learner_id,
  current_level_code,
  target_level_code,
  learning_goal_code,
  preferred_exam_standard_code,
  expected_exam_date,
  goal_updated_at,
  data_origin
) ON TABLE "visitors" FROM "shd_auth_admin";
REVOKE SELECT (data_origin, first_seen_at, last_active_at) ON TABLE "visitors" FROM "shd_auth_admin";
REVOKE SELECT (id, visitor_token_hash) ON TABLE "visitors" FROM "shd_privacy_admin";
REVOKE SELECT (id, visitor_id, learner_id, started_at) ON TABLE "exam_attempts" FROM "shd_privacy_admin";

--> statement-breakpoint

DROP TABLE IF EXISTS "gift_code_redemptions";

--> statement-breakpoint

DROP INDEX IF EXISTS "idx_visitors_learner_id";

ALTER TABLE "visitors"
  DROP CONSTRAINT IF EXISTS "chk_visitors_expected_exam_date",
  DROP CONSTRAINT IF EXISTS "chk_visitors_preferred_exam_standard",
  DROP COLUMN IF EXISTS "goal_updated_at",
  DROP COLUMN IF EXISTS "expected_exam_date",
  DROP COLUMN IF EXISTS "preferred_exam_standard_code",
  DROP COLUMN IF EXISTS "learning_goal_code",
  DROP COLUMN IF EXISTS "target_level_code",
  DROP COLUMN IF EXISTS "current_level_code",
  DROP COLUMN IF EXISTS "learner_id";

--> statement-breakpoint

ALTER TABLE "learners"
  DROP CONSTRAINT IF EXISTS "chk_learners_expected_exam_date",
  DROP CONSTRAINT IF EXISTS "chk_learners_preferred_exam_standard",
  DROP COLUMN IF EXISTS "expected_exam_date",
  DROP COLUMN IF EXISTS "preferred_exam_standard_code",
  DROP COLUMN IF EXISTS "current_level_code";

--> statement-breakpoint

DELETE FROM "__shd_migrations"
WHERE "name" = '0048_wp_web_01_student_hub_profile.sql';
