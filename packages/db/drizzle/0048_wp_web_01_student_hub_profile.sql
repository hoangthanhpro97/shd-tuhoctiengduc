-- Migration: 0048_wp_web_01_student_hub_profile.sql
-- WP-WEB-01: Nối dữ liệu DB thật cho Không gian Học tập (/hoc-tap) & Tài khoản (/tai-khoan)
--   1. Mở rộng mục tiêu học tập tự cập nhật trên `learners` & `visitors` (`current_level_code`,
--      `preferred_exam_standard_code`, `expected_exam_date`, liên kết `visitors.learner_id`).
--   2. Thêm bảng `gift_code_redemptions` (INV-34, owner `shd_privacy_admin`) lưu lịch sử/trạng thái
--      mã kích hoạt thực tế theo từng phiên/học viên.
--   3. Bổ sung 5 RPC SECURITY DEFINER cho `shd_app` (`get_student_learning_hub`,
--      `get_student_account_profile`, `update_student_account_goal`, `revoke_student_career_consent`,
--      `redeem_gift_code_for_visitor`) chạy Zero-Direct-Write & không cấp quyền SELECT trực tiếp
--      lên `learners`, `guardians`, `learning_events`, `answer_keys` (bảo toàn INV-34, INV-40, INV-01).
-- Nguyên tắc: Additive-only + Privacy-by-Design; không sửa migrations 0000-0047.

-- ============================================================================
-- 1. MỞ RỘNG CỘT MỤC TIÊU HỌC TẬP TRÊN `learners` & `visitors`
-- ============================================================================

ALTER TABLE "learners"
  ADD COLUMN IF NOT EXISTS "current_level_code" varchar(16) REFERENCES "levels"("code") ON UPDATE CASCADE ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "preferred_exam_standard_code" varchar(32),
  ADD COLUMN IF NOT EXISTS "expected_exam_date" date;

--> statement-breakpoint

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_learners_preferred_exam_standard'
      AND conrelid = 'public.learners'::regclass
  ) THEN
    ALTER TABLE "learners"
      ADD CONSTRAINT "chk_learners_preferred_exam_standard"
      CHECK ("preferred_exam_standard_code" IS NULL OR "preferred_exam_standard_code" IN ('oesd', 'goethe', 'telc'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_learners_expected_exam_date'
      AND conrelid = 'public.learners'::regclass
  ) THEN
    ALTER TABLE "learners"
      ADD CONSTRAINT "chk_learners_expected_exam_date"
      CHECK (
        "expected_exam_date" IS NULL
        OR ("expected_exam_date" >= DATE '2020-01-01' AND "expected_exam_date" <= DATE '2040-12-31')
      );
  END IF;
END $$;

--> statement-breakpoint

ALTER TABLE "visitors"
  ADD COLUMN IF NOT EXISTS "learner_id" uuid REFERENCES "learners"("id") ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "current_level_code" varchar(16) REFERENCES "levels"("code") ON UPDATE CASCADE ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "target_level_code" varchar(16) REFERENCES "levels"("code") ON UPDATE CASCADE ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "learning_goal_code" varchar(32) REFERENCES "learning_goals"("code") ON UPDATE CASCADE ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "preferred_exam_standard_code" varchar(32),
  ADD COLUMN IF NOT EXISTS "expected_exam_date" date,
  ADD COLUMN IF NOT EXISTS "goal_updated_at" timestamptz;

--> statement-breakpoint

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_visitors_preferred_exam_standard'
      AND conrelid = 'public.visitors'::regclass
  ) THEN
    ALTER TABLE "visitors"
      ADD CONSTRAINT "chk_visitors_preferred_exam_standard"
      CHECK ("preferred_exam_standard_code" IS NULL OR "preferred_exam_standard_code" IN ('oesd', 'goethe', 'telc'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_visitors_expected_exam_date'
      AND conrelid = 'public.visitors'::regclass
  ) THEN
    ALTER TABLE "visitors"
      ADD CONSTRAINT "chk_visitors_expected_exam_date"
      CHECK (
        "expected_exam_date" IS NULL
        OR ("expected_exam_date" >= DATE '2020-01-01' AND "expected_exam_date" <= DATE '2040-12-31')
      );
  END IF;
END $$;

--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "idx_visitors_learner_id"
  ON "visitors" ("learner_id")
  WHERE "learner_id" IS NOT NULL;

--> statement-breakpoint

-- ============================================================================
-- 2. BẢNG LỊCH SỬ KÍCH HOẠT GIFT CODE (`gift_code_redemptions`) — INV-34
-- ============================================================================

CREATE TABLE IF NOT EXISTS "gift_code_redemptions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "gift_code" varchar(50) NOT NULL REFERENCES "gift_codes"("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  "visitor_id" uuid NOT NULL REFERENCES "visitors"("id") ON DELETE CASCADE,
  "learner_id" uuid REFERENCES "learners"("id") ON DELETE SET NULL,
  "days_granted" integer NOT NULL,
  "status" varchar(24) NOT NULL DEFAULT 'active',
  "redeemed_at" timestamptz NOT NULL DEFAULT now(),
  "expires_at" timestamptz NOT NULL,
  CONSTRAINT "chk_gcr_days_granted" CHECK ("days_granted" > 0),
  CONSTRAINT "chk_gcr_status" CHECK ("status" IN ('active', 'expired', 'revoked')),
  CONSTRAINT "chk_gcr_dates" CHECK ("expires_at" >= "redeemed_at")
);

CREATE INDEX IF NOT EXISTS "idx_gcr_visitor_redeemed"
  ON "gift_code_redemptions" ("visitor_id", "redeemed_at" DESC);

CREATE INDEX IF NOT EXISTS "idx_gcr_learner_redeemed"
  ON "gift_code_redemptions" ("learner_id", "redeemed_at" DESC)
  WHERE "learner_id" IS NOT NULL;

CREATE INDEX IF NOT EXISTS "idx_gcr_code_redeemed"
  ON "gift_code_redemptions" ("gift_code", "redeemed_at" DESC);

ALTER TABLE "gift_code_redemptions" OWNER TO "shd_privacy_admin";
REVOKE ALL ON TABLE "gift_code_redemptions" FROM PUBLIC, "shd_app", "shd_worker", "shd_staff_api", "shd_readonly";
GRANT SELECT ON TABLE "gift_code_redemptions" TO "shd_staff_api", "shd_readonly";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "gift_code_redemptions" TO "shd_privacy_admin";

--> statement-breakpoint

-- ============================================================================
-- 3. CẤP QUYỀN TỐI THIỂU CHO OWNER HÀM SECURITY DEFINER & BẢO TOÀN INV-40/INV-01
-- ============================================================================

REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLE "learners", "guardians" FROM "shd_app";
REVOKE SELECT, UPDATE, DELETE, TRUNCATE ON TABLE "learning_events" FROM "shd_app";
REVOKE ALL ON TABLE "answer_keys" FROM "shd_app", "shd_auth_admin", "shd_privacy_admin";

GRANT SELECT (
  id,
  visitor_token_hash,
  learner_id,
  data_origin,
  current_level_code,
  target_level_code,
  learning_goal_code,
  preferred_exam_standard_code,
  expected_exam_date,
  goal_updated_at,
  first_seen_at,
  last_active_at
) ON TABLE "visitors" TO "shd_auth_admin";

GRANT UPDATE (
  learner_id,
  current_level_code,
  target_level_code,
  learning_goal_code,
  preferred_exam_standard_code,
  expected_exam_date,
  goal_updated_at,
  data_origin
) ON TABLE "visitors" TO "shd_auth_admin";

GRANT SELECT ON TABLE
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
  "gift_codes",
  "gift_code_redemptions"
TO "shd_auth_admin";

GRANT SELECT (id, attempt_id, visitor_id, event_name, event_payload, created_at)
  ON TABLE "learning_events" TO "shd_auth_admin";

GRANT INSERT ON TABLE "data_requests", "audit_logs" TO "shd_auth_admin";

GRANT SELECT (id, visitor_token_hash, learner_id) ON TABLE "visitors" TO "shd_privacy_admin";
GRANT SELECT (id, visitor_id, learner_id, started_at) ON TABLE "exam_attempts" TO "shd_privacy_admin";

--> statement-breakpoint

-- ============================================================================
-- 4. RPC `get_student_learning_hub(p_caller_token_hash, p_data_origin)`
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_student_learning_hub(
  p_caller_token_hash varchar(64),
  p_data_origin varchar(24) DEFAULT 'test'
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_visitor record;
  v_learner_id uuid;
  v_lr_current_level varchar(16) := NULL;
  v_lr_target_level varchar(16) := NULL;
  v_lr_learning_goal varchar(32) := NULL;
  v_lr_standard varchar(32) := NULL;
  v_lr_exam_date date := NULL;
  v_lr_goal_updated timestamptz := NULL;
  v_data_origin varchar(24);
  v_today_vn text;
  v_goal jsonb;
  v_active_gift_pass jsonb;
  v_activity_dates jsonb;
  v_attempts jsonb;
  v_section_scores jsonb;
  v_lesson_completions integer := 0;
  v_diktat_completions integer := 0;
  v_event_active_seconds integer := 0;
  v_attempt_active_seconds integer := 0;
  v_learning_events_count integer := 0;
BEGIN
  v_data_origin := CASE
    WHEN p_data_origin IN ('production', 'demo', 'test', 'legacy_unclassified') THEN p_data_origin
    ELSE 'test'
  END;

  v_today_vn := to_char(clock_timestamp() AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD');

  SELECT
    v.id,
    v.learner_id,
    v.data_origin,
    v.current_level_code,
    v.target_level_code,
    v.learning_goal_code,
    v.preferred_exam_standard_code,
    v.expected_exam_date,
    v.goal_updated_at,
    v.first_seen_at,
    v.last_active_at
  INTO v_visitor
  FROM public.visitors v
  WHERE v.visitor_token_hash = p_caller_token_hash
  LIMIT 1;

  IF v_visitor.id IS NULL THEN
    RETURN jsonb_build_object(
      'hasVisitor', false,
      'todayVn', v_today_vn,
      'dataOrigin', v_data_origin,
      'goal', NULL,
      'activeGiftPass', NULL,
      'activityDatesVn', '[]'::jsonb,
      'activeStudySeconds', 0,
      'lessonCompletionsCount', 0,
      'diktatCompletionsCount', 0,
      'learningEventsCount', 0,
      'attempts', '[]'::jsonb,
      'sectionScores', '[]'::jsonb
    );
  END IF;

  v_learner_id := COALESCE(
    v_visitor.learner_id,
    (
      SELECT ea.learner_id
      FROM public.exam_attempts ea
      WHERE ea.visitor_id = v_visitor.id
        AND ea.learner_id IS NOT NULL
      ORDER BY ea.started_at DESC
      LIMIT 1
    )
  );

  IF v_learner_id IS NOT NULL THEN
    SELECT
      lr.current_level_code,
      lr.target_level_code,
      lr.learning_goal_code,
      lr.preferred_exam_standard_code,
      lr.expected_exam_date,
      lr.goal_updated_at
    INTO
      v_lr_current_level,
      v_lr_target_level,
      v_lr_learning_goal,
      v_lr_standard,
      v_lr_exam_date,
      v_lr_goal_updated
    FROM public.learners lr
    WHERE lr.id = v_learner_id
    LIMIT 1;
  END IF;

  SELECT jsonb_build_object(
    'currentLevelCode', COALESCE(v_lr_current_level, v_visitor.current_level_code),
    'targetLevelCode', COALESCE(v_lr_target_level, v_visitor.target_level_code),
    'learningGoalCode', COALESCE(v_lr_learning_goal, v_visitor.learning_goal_code),
    'learningGoalName', (
      SELECT lg.name
      FROM public.learning_goals lg
      WHERE lg.code = COALESCE(v_lr_learning_goal, v_visitor.learning_goal_code)
      LIMIT 1
    ),
    'preferredExamStandardCode', COALESCE(v_lr_standard, v_visitor.preferred_exam_standard_code),
    'expectedExamDate', to_char(COALESCE(v_lr_exam_date, v_visitor.expected_exam_date), 'YYYY-MM-DD'),
    'goalUpdatedAt', GREATEST(v_lr_goal_updated, v_visitor.goal_updated_at)
  ) INTO v_goal;

  SELECT jsonb_build_object(
    'redemptionId', gcr.id,
    'giftCode', gcr.gift_code,
    'description', gc.description,
    'daysGranted', gcr.days_granted,
    'redeemedAt', gcr.redeemed_at,
    'expiresAt', gcr.expires_at,
    'daysRemaining', GREATEST(1, CEIL(EXTRACT(EPOCH FROM (gcr.expires_at - clock_timestamp())) / 86400.0))::integer
  ) INTO v_active_gift_pass
  FROM public.gift_code_redemptions gcr
  JOIN public.gift_codes gc ON gc.code = gcr.gift_code
  WHERE (
    gcr.visitor_id = v_visitor.id
    OR (v_learner_id IS NOT NULL AND gcr.learner_id = v_learner_id)
  )
    AND gcr.status = 'active'
    AND gcr.expires_at > clock_timestamp()
  ORDER BY gcr.expires_at DESC, gcr.redeemed_at DESC
  LIMIT 1;

  WITH filtered_attempts AS (
    SELECT
      ea.id,
      ea.version_id,
      ea.mode,
      ea.section_filter,
      ea.status,
      ea.started_at,
      ea.expires_at,
      ea.submitted_at,
      e.slug AS exam_slug,
      e.title AS exam_title,
      e.provider_format,
      e.time_limit_seconds,
      lv.code AS cefr_level,
      r.id AS result_id,
      r.total_score,
      r.max_possible_score,
      r.percentage,
      r.cefr_estimate_code,
      r.benchmark_status_code,
      r.graded_at,
      COALESCE(ent.full_solution_unlocked, false) AS full_solution_unlocked,
      (
        SELECT COUNT(*)::integer
        FROM public.attempt_answers aa
        WHERE aa.attempt_id = ea.id
          AND aa.selected_option_label IS NOT NULL
      ) AS answered_count,
      (
        SELECT MAX(aa.answered_at)
        FROM public.attempt_answers aa
        WHERE aa.attempt_id = ea.id
      ) AS last_answered_at,
      (
        SELECT COUNT(*)::integer
        FROM public.questions q
        JOIN public.sections s ON s.id = q.section_id
        JOIN public.skills sk ON sk.id = s.skill_id
        WHERE q.version_id = ea.version_id
          AND (ea.section_filter = 'all' OR lower(sk.code) = ea.section_filter)
      ) AS total_questions
    FROM public.exam_attempts ea
    JOIN public.exam_versions ev ON ev.id = ea.version_id
    JOIN public.exams e ON e.id = ev.exam_id
    JOIN public.levels lv ON lv.id = e.level_id
    LEFT JOIN public.results r ON r.attempt_id = ea.id
    LEFT JOIN public.attempt_entitlements ent ON ent.attempt_id = ea.id
    WHERE ea.visitor_id = v_visitor.id
      AND COALESCE(
        (
          SELECT CASE
            WHEN (le2.event_payload->>'data_origin') IN ('production', 'demo', 'test')
              THEN (le2.event_payload->>'data_origin')
            ELSE 'legacy_unclassified'
          END
          FROM public.learning_events le2
          WHERE le2.attempt_id = ea.id
          ORDER BY le2.created_at DESC
          LIMIT 1
        ),
        CASE
          WHEN v_visitor.data_origin IN ('production', 'demo', 'test') THEN v_visitor.data_origin
          ELSE 'legacy_unclassified'
        END
      ) = v_data_origin
  ),
  filtered_events AS (
    SELECT
      le.id,
      le.attempt_id,
      le.event_name,
      le.event_payload,
      le.created_at
    FROM public.learning_events le
    WHERE le.visitor_id = v_visitor.id
      AND (
        CASE
          WHEN (le.event_payload->>'data_origin') IN ('production', 'demo', 'test')
            THEN (le.event_payload->>'data_origin')
          ELSE 'legacy_unclassified'
        END
      ) = v_data_origin
  )
  SELECT
    COALESCE((
      SELECT jsonb_agg(day_vn ORDER BY day_vn DESC)
      FROM (
        SELECT DISTINCT to_char(fa.started_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') AS day_vn
        FROM filtered_attempts fa
        UNION
        SELECT DISTINCT to_char(fa.submitted_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') AS day_vn
        FROM filtered_attempts fa
        WHERE fa.submitted_at IS NOT NULL
        UNION
        SELECT DISTINCT to_char(fe.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') AS day_vn
        FROM filtered_events fe
        WHERE fe.event_name IN (
          'exam_started',
          'exam_submitted',
          'lesson_started',
          'lesson_completed',
          'diktat_completed',
          'audio_played',
          'explanation_viewed',
          'learning_session_ended'
        )
      ) d
    ), '[]'::jsonb),
    COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'attemptId', fa.id,
          'examSlug', fa.exam_slug,
          'examTitle', fa.exam_title,
          'providerFormat', fa.provider_format,
          'cefrLevel', fa.cefr_level,
          'mode', fa.mode,
          'sectionFilter', fa.section_filter,
          'practiceKind', CASE WHEN fa.section_filter = 'all' AND fa.mode = 'exam' THEN 'full_test' ELSE 'skill_practice' END,
          'status', fa.status,
          'startedAt', fa.started_at,
          'submittedAt', fa.submitted_at,
          'answeredCount', fa.answered_count,
          'totalQuestions', fa.total_questions,
          'totalScore', fa.total_score,
          'maxPossibleScore', fa.max_possible_score,
          'percentage', fa.percentage,
          'cefrEstimateCode', fa.cefr_estimate_code,
          'benchmarkStatusCode', fa.benchmark_status_code,
          'fullSolutionUnlocked', fa.full_solution_unlocked
        )
        ORDER BY fa.started_at DESC
      )
      FROM (SELECT * FROM filtered_attempts ORDER BY started_at DESC LIMIT 50) fa
    ), '[]'::jsonb),
    COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'attemptId', fa.id,
          'examSlug', fa.exam_slug,
          'examTitle', fa.exam_title,
          'providerFormat', fa.provider_format,
          'cefrLevel', fa.cefr_level,
          'practiceKind', CASE WHEN fa.section_filter = 'all' AND fa.mode = 'exam' THEN 'full_test' ELSE 'skill_practice' END,
          'skillCode', sk.code,
          'sectionId', s.id,
          'sourceSectionId', s.source_section_id,
          'sectionOrder', s.section_order,
          'sectionTitle', s.title,
          'score', rss.score,
          'maxScore', rss.max_score,
          'percentage', CASE WHEN rss.max_score > 0 THEN ROUND((rss.score / rss.max_score) * 100.0, 2) ELSE 0 END,
          'cefrCode', rss.cefr_code,
          'gradedAt', fa.graded_at
        )
        ORDER BY fa.graded_at DESC NULLS LAST, s.section_order ASC
      )
      FROM filtered_attempts fa
      JOIN public.result_section_scores rss ON rss.result_id = fa.result_id
      JOIN public.sections s ON s.id = rss.section_id
      JOIN public.skills sk ON sk.id = s.skill_id
      WHERE fa.result_id IS NOT NULL
    ), '[]'::jsonb),
    COALESCE((
      SELECT COUNT(*)::integer
      FROM filtered_events fe
      WHERE fe.event_name IN ('lesson_completed', 'diktat_completed')
    ), 0),
    COALESCE((
      SELECT COUNT(*)::integer
      FROM filtered_events fe
      WHERE fe.event_name = 'diktat_completed'
    ), 0),
    COALESCE((
      SELECT ROUND(SUM(
        CASE
          WHEN (fe.attempt_id IS NULL OR COALESCE(fe.event_payload->>'module', '') <> 'online_test')
           AND (fe.event_payload->>'durationSec') ~ '^[0-9]{1,5}(\.[0-9]{1,2})?$'
          THEN LEAST(7200, GREATEST(0, (fe.event_payload->>'durationSec')::numeric))
          ELSE 0
        END
      ))::integer
      FROM filtered_events fe
    ), 0),
    COALESCE((
      SELECT SUM(
        CASE
          WHEN fa.submitted_at IS NOT NULL OR fa.last_answered_at IS NOT NULL THEN
            GREATEST(
              0,
              LEAST(
                COALESCE(fa.time_limit_seconds, 3900),
                ROUND(EXTRACT(EPOCH FROM (COALESCE(fa.submitted_at, fa.last_answered_at) - fa.started_at)))::integer
              )
            )
          ELSE 0
        END
      )::integer
      FROM filtered_attempts fa
    ), 0),
    COALESCE((
      SELECT COUNT(*)::integer
      FROM filtered_events fe
      WHERE fe.event_name IN (
        'exam_started',
        'exam_submitted',
        'lesson_started',
        'lesson_completed',
        'diktat_completed',
        'audio_played',
        'explanation_viewed',
        'learning_session_ended'
      )
    ), 0)
  INTO
    v_activity_dates,
    v_attempts,
    v_section_scores,
    v_lesson_completions,
    v_diktat_completions,
    v_event_active_seconds,
    v_attempt_active_seconds,
    v_learning_events_count;

  RETURN jsonb_build_object(
    'hasVisitor', true,
    'todayVn', v_today_vn,
    'dataOrigin', v_data_origin,
    'goal', v_goal,
    'activeGiftPass', v_active_gift_pass,
    'activityDatesVn', v_activity_dates,
    'activeStudySeconds', (v_event_active_seconds + v_attempt_active_seconds),
    'lessonCompletionsCount', v_lesson_completions,
    'diktatCompletionsCount', v_diktat_completions,
    'learningEventsCount', v_learning_events_count,
    'attempts', v_attempts,
    'sectionScores', v_section_scores
  );
END;
$$;

ALTER FUNCTION public.get_student_learning_hub(varchar, varchar) OWNER TO "shd_auth_admin";
REVOKE ALL ON FUNCTION public.get_student_learning_hub(varchar, varchar) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_student_learning_hub(varchar, varchar) TO "shd_app";

--> statement-breakpoint

-- ============================================================================
-- 5. RPC `get_student_account_profile(p_caller_token_hash)`
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_student_account_profile(
  p_caller_token_hash varchar(64)
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_visitor record;
  v_learner_id uuid := NULL;
  v_lr_full_name_masked text := NULL;
  v_lr_email_masked text := NULL;
  v_lr_phone_masked text := NULL;
  v_lr_age_group varchar(32) := NULL;
  v_lr_is_under_18 boolean := false;
  v_lr_phone_verified_at timestamptz := NULL;
  v_lr_created_at timestamptz := NULL;
  v_lr_current_level varchar(16) := NULL;
  v_lr_target_level varchar(16) := NULL;
  v_lr_learning_goal varchar(32) := NULL;
  v_lr_standard varchar(32) := NULL;
  v_lr_exam_date date := NULL;
  v_lr_goal_updated timestamptz := NULL;
  v_gd_relationship varchar(32) := NULL;
  v_gd_status varchar(32) := NULL;
  v_gd_requested_at timestamptz := NULL;
  v_gd_verified_at timestamptz := NULL;
  v_marketing_opt_out_at timestamptz := NULL;
  v_consents jsonb;
  v_gift_redemptions jsonb;
  v_active_gift_pass jsonb;
BEGIN
  SELECT
    v.id,
    v.learner_id,
    v.current_level_code,
    v.target_level_code,
    v.learning_goal_code,
    v.preferred_exam_standard_code,
    v.expected_exam_date,
    v.goal_updated_at,
    v.first_seen_at
  INTO v_visitor
  FROM public.visitors v
  WHERE v.visitor_token_hash = p_caller_token_hash
  LIMIT 1;

  IF v_visitor.id IS NOT NULL THEN
    v_learner_id := COALESCE(
      v_visitor.learner_id,
      (
        SELECT ea.learner_id
        FROM public.exam_attempts ea
        WHERE ea.visitor_id = v_visitor.id
          AND ea.learner_id IS NOT NULL
        ORDER BY ea.started_at DESC
        LIMIT 1
      )
    );
  END IF;

  IF v_learner_id IS NOT NULL THEN
    SELECT
      CASE
        WHEN lr.anonymized_at IS NOT NULL THEN 'Đã ẩn danh'
        ELSE overlay(lr.full_name placing '***' from 3 for 10)
      END,
      CASE
        WHEN lr.anonymized_at IS NOT NULL THEN '***@***.***'
        WHEN lr.email IS NOT NULL AND position('@' in lr.email) > 1 THEN
          '*******@' || split_part(lr.email, '@', 2)
        ELSE NULL
      END,
      CASE
        WHEN lr.anonymized_at IS NOT NULL THEN NULL
        WHEN lr.phone_encrypted IS NOT NULL
             AND btrim(lr.phone_encrypted) LIKE '{%'
             AND lr.phone_encrypted ~ '"masked"\s*:\s*"[^"]+"'
        THEN substring(lr.phone_encrypted FROM '"masked"\s*:\s*"([^"]+)"')
        WHEN lr.phone_encrypted ~ '^\+?[0-9][0-9\s.-]{6,}$'
        THEN CASE
          WHEN length(regexp_replace(lr.phone_encrypted, '[^0-9]', '', 'g')) >= 7
          THEN left(regexp_replace(lr.phone_encrypted, '[^0-9]', '', 'g'), 3)
            || '****'
            || right(regexp_replace(lr.phone_encrypted, '[^0-9]', '', 'g'), 3)
          ELSE '09x****xxx'
        END
        ELSE '09x****xxx'
      END,
      lr.age_group,
      lr.is_under_18,
      lr.phone_verified_at,
      lr.created_at,
      lr.current_level_code,
      lr.target_level_code,
      lr.learning_goal_code,
      lr.preferred_exam_standard_code,
      lr.expected_exam_date,
      lr.goal_updated_at
    INTO
      v_lr_full_name_masked,
      v_lr_email_masked,
      v_lr_phone_masked,
      v_lr_age_group,
      v_lr_is_under_18,
      v_lr_phone_verified_at,
      v_lr_created_at,
      v_lr_current_level,
      v_lr_target_level,
      v_lr_learning_goal,
      v_lr_standard,
      v_lr_exam_date,
      v_lr_goal_updated
    FROM public.learners lr
    WHERE lr.id = v_learner_id
    LIMIT 1;

    SELECT
      g.relationship,
      g.verification_status,
      g.requested_at,
      g.verified_at
    INTO
      v_gd_relationship,
      v_gd_status,
      v_gd_requested_at,
      v_gd_verified_at
    FROM public.guardians g
    WHERE g.learner_id = v_learner_id
    LIMIT 1;

    SELECT ld.marketing_opt_out_at
    INTO v_marketing_opt_out_at
    FROM public.leads ld
    WHERE ld.learner_id = v_learner_id
    LIMIT 1;
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'purposeCode', cp.code,
        'purposeName', cp.name,
        'isMandatory', cp.is_mandatory,
        'versionNumber', ct.version_number,
        'legalContent', ct.legal_content,
        'recipientEntities', ct.recipient_entities,
        'status', CASE
          WHEN cp.code = 'shd_career' AND v_marketing_opt_out_at IS NOT NULL THEN 'revoked'
          WHEN latest_c.action IS NOT NULL THEN latest_c.action
          ELSE 'not_recorded'
        END,
        'recordedAt', CASE
          WHEN cp.code = 'shd_career' AND v_marketing_opt_out_at IS NOT NULL
            THEN GREATEST(v_marketing_opt_out_at, latest_c.recorded_at)
          ELSE latest_c.recorded_at
        END,
        'captureMethod', latest_c.capture_method
      )
      ORDER BY cp.is_mandatory DESC, cp.code ASC
    ),
    '[]'::jsonb
  ) INTO v_consents
  FROM public.consent_purposes cp
  LEFT JOIN LATERAL (
    SELECT t.id, t.version_number, t.legal_content, t.recipient_entities
    FROM public.consent_texts t
    WHERE t.purpose_id = cp.id
      AND t.target_audience = 'learner'
    ORDER BY t.version_number DESC, t.published_at DESC
    LIMIT 1
  ) ct ON true
  LEFT JOIN LATERAL (
    SELECT c.action, c.capture_method, c.recorded_at
    FROM public.consents c
    JOIN public.consent_texts ctxt ON ctxt.id = c.consent_text_id
    WHERE v_learner_id IS NOT NULL
      AND c.learner_id = v_learner_id
      AND ctxt.purpose_id = cp.id
    ORDER BY c.recorded_at DESC, c.id DESC
    LIMIT 1
  ) latest_c ON true
  WHERE cp.is_active = true;

  IF v_visitor.id IS NOT NULL THEN
    SELECT COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'id', gcr.id,
          'giftCode', gcr.gift_code,
          'description', gc.description,
          'daysGranted', gcr.days_granted,
          'status', CASE
            WHEN gcr.status = 'active' AND gcr.expires_at <= clock_timestamp() THEN 'expired'
            ELSE gcr.status
          END,
          'redeemedAt', gcr.redeemed_at,
          'expiresAt', gcr.expires_at
        )
        ORDER BY gcr.redeemed_at DESC
      ),
      '[]'::jsonb
    ) INTO v_gift_redemptions
    FROM (
      SELECT r.*
      FROM public.gift_code_redemptions r
      WHERE r.visitor_id = v_visitor.id
         OR (v_learner_id IS NOT NULL AND r.learner_id = v_learner_id)
      ORDER BY r.redeemed_at DESC
      LIMIT 20
    ) gcr
    JOIN public.gift_codes gc ON gc.code = gcr.gift_code;

    SELECT jsonb_build_object(
      'redemptionId', gcr.id,
      'giftCode', gcr.gift_code,
      'description', gc.description,
      'daysGranted', gcr.days_granted,
      'redeemedAt', gcr.redeemed_at,
      'expiresAt', gcr.expires_at,
      'daysRemaining', GREATEST(1, CEIL(EXTRACT(EPOCH FROM (gcr.expires_at - clock_timestamp())) / 86400.0))::integer
    ) INTO v_active_gift_pass
    FROM public.gift_code_redemptions gcr
    JOIN public.gift_codes gc ON gc.code = gcr.gift_code
    WHERE (
      gcr.visitor_id = v_visitor.id
      OR (v_learner_id IS NOT NULL AND gcr.learner_id = v_learner_id)
    )
      AND gcr.status = 'active'
      AND gcr.expires_at > clock_timestamp()
    ORDER BY gcr.expires_at DESC, gcr.redeemed_at DESC
    LIMIT 1;
  ELSE
    v_gift_redemptions := '[]'::jsonb;
    v_active_gift_pass := NULL;
  END IF;

  RETURN jsonb_build_object(
    'hasVisitor', (v_visitor.id IS NOT NULL),
    'hasLearnerProfile', (v_learner_id IS NOT NULL),
    'memberSince', COALESCE(v_lr_created_at, v_visitor.first_seen_at),
    'identity', CASE
      WHEN v_learner_id IS NOT NULL THEN jsonb_build_object(
        'fullNameMasked', v_lr_full_name_masked,
        'emailMasked', v_lr_email_masked,
        'phoneMasked', v_lr_phone_masked,
        'phoneVerified', (v_lr_phone_verified_at IS NOT NULL),
        'ageGroup', v_lr_age_group,
        'isUnder18', v_lr_is_under_18
      )
      ELSE NULL
    END,
    'guardian', CASE
      WHEN v_learner_id IS NOT NULL AND v_lr_is_under_18 THEN jsonb_build_object(
        'required', true,
        'relationship', COALESCE(v_gd_relationship, 'parent'),
        'verificationStatus', COALESCE(v_gd_status, 'pending'),
        'requestedAt', v_gd_requested_at,
        'verifiedAt', v_gd_verified_at
      )
      ELSE NULL
    END,
    'goal', jsonb_build_object(
      'currentLevelCode', COALESCE(v_lr_current_level, v_visitor.current_level_code),
      'targetLevelCode', COALESCE(v_lr_target_level, v_visitor.target_level_code),
      'learningGoalCode', COALESCE(v_lr_learning_goal, v_visitor.learning_goal_code),
      'preferredExamStandardCode', COALESCE(v_lr_standard, v_visitor.preferred_exam_standard_code),
      'expectedExamDate', to_char(COALESCE(v_lr_exam_date, v_visitor.expected_exam_date), 'YYYY-MM-DD'),
      'goalUpdatedAt', GREATEST(v_lr_goal_updated, v_visitor.goal_updated_at)
    ),
    'marketingOptedOut', (v_marketing_opt_out_at IS NOT NULL),
    'marketingOptOutAt', v_marketing_opt_out_at,
    'consents', v_consents,
    'activeGiftPass', v_active_gift_pass,
    'giftRedemptions', v_gift_redemptions
  );
END;
$$;

ALTER FUNCTION public.get_student_account_profile(varchar) OWNER TO "shd_auth_admin";
REVOKE ALL ON FUNCTION public.get_student_account_profile(varchar) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_student_account_profile(varchar) TO "shd_app";

--> statement-breakpoint

-- ============================================================================
-- 6. RPC `update_student_account_goal(...)`
-- ============================================================================

CREATE OR REPLACE FUNCTION public.update_student_account_goal(
  p_caller_token_hash varchar(64),
  p_current_level_code varchar(16) DEFAULT NULL,
  p_target_level_code varchar(16) DEFAULT NULL,
  p_learning_goal_code varchar(32) DEFAULT NULL,
  p_preferred_exam_standard_code varchar(32) DEFAULT NULL,
  p_expected_exam_date date DEFAULT NULL,
  p_data_origin varchar(24) DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_visitor_id uuid;
  v_visitor_learner_id uuid;
  v_visitor_origin varchar(24);
  v_learner_id uuid;
  v_goal_id uuid;
  v_now timestamptz := clock_timestamp();
BEGIN
  SELECT v.id, v.learner_id, v.data_origin
  INTO v_visitor_id, v_visitor_learner_id, v_visitor_origin
  FROM public.visitors v
  WHERE v.visitor_token_hash = p_caller_token_hash
  LIMIT 1;

  IF v_visitor_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Visitor does not exist' USING ERRCODE = '28000';
  END IF;

  IF p_current_level_code IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.levels WHERE code = p_current_level_code) THEN
      RAISE EXCEPTION 'INVALID_ARGUMENT: Trình độ hiện tại không hợp lệ' USING ERRCODE = '22000';
    END IF;
  END IF;

  IF p_target_level_code IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.levels WHERE code = p_target_level_code) THEN
      RAISE EXCEPTION 'INVALID_ARGUMENT: Trình độ mục tiêu không hợp lệ' USING ERRCODE = '22000';
    END IF;
  END IF;

  IF p_learning_goal_code IS NOT NULL THEN
    SELECT id INTO v_goal_id
    FROM public.learning_goals
    WHERE code = p_learning_goal_code
    LIMIT 1;
    IF v_goal_id IS NULL THEN
      RAISE EXCEPTION 'INVALID_ARGUMENT: Mục đích học tập không hợp lệ' USING ERRCODE = '22000';
    END IF;
  END IF;

  IF p_preferred_exam_standard_code IS NOT NULL THEN
    IF p_preferred_exam_standard_code NOT IN ('oesd', 'goethe', 'telc') THEN
      RAISE EXCEPTION 'INVALID_ARGUMENT: Chuẩn thi mục tiêu không hợp lệ' USING ERRCODE = '22000';
    END IF;
  END IF;

  IF p_expected_exam_date IS NOT NULL THEN
    IF p_expected_exam_date < DATE '2020-01-01' OR p_expected_exam_date > DATE '2040-12-31' THEN
      RAISE EXCEPTION 'INVALID_ARGUMENT: Ngày dự kiến thi không hợp lệ' USING ERRCODE = '22000';
    END IF;
  END IF;

  v_learner_id := COALESCE(
    v_visitor_learner_id,
    (
      SELECT ea.learner_id
      FROM public.exam_attempts ea
      WHERE ea.visitor_id = v_visitor_id
        AND ea.learner_id IS NOT NULL
      ORDER BY ea.started_at DESC
      LIMIT 1
    )
  );

  UPDATE public.visitors
  SET
    learner_id = COALESCE(v_learner_id, learner_id),
    current_level_code = p_current_level_code,
    target_level_code = p_target_level_code,
    learning_goal_code = p_learning_goal_code,
    preferred_exam_standard_code = p_preferred_exam_standard_code,
    expected_exam_date = p_expected_exam_date,
    goal_updated_at = v_now,
    data_origin = CASE
      WHEN v_visitor_origin = 'legacy_unclassified'
       AND p_data_origin IN ('production', 'demo', 'test')
      THEN p_data_origin
      ELSE data_origin
    END
  WHERE id = v_visitor_id;

  IF v_learner_id IS NOT NULL THEN
    UPDATE public.learners
    SET
      current_level_code = p_current_level_code,
      target_level_code = p_target_level_code,
      learning_goal_code = p_learning_goal_code,
      preferred_exam_standard_code = p_preferred_exam_standard_code,
      expected_exam_date = p_expected_exam_date,
      goal_updated_at = v_now,
      goal_updated_by = 'learner_self_service'
    WHERE id = v_learner_id;

    IF v_goal_id IS NOT NULL THEN
      UPDATE public.leads
      SET learning_goal_id = v_goal_id
      WHERE learner_id = v_learner_id;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'currentLevelCode', p_current_level_code,
    'targetLevelCode', p_target_level_code,
    'learningGoalCode', p_learning_goal_code,
    'preferredExamStandardCode', p_preferred_exam_standard_code,
    'expectedExamDate', to_char(p_expected_exam_date, 'YYYY-MM-DD'),
    'goalUpdatedAt', v_now
  );
END;
$$;

ALTER FUNCTION public.update_student_account_goal(varchar, varchar, varchar, varchar, varchar, date, varchar) OWNER TO "shd_auth_admin";
REVOKE ALL ON FUNCTION public.update_student_account_goal(varchar, varchar, varchar, varchar, varchar, date, varchar) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_student_account_goal(varchar, varchar, varchar, varchar, varchar, date, varchar) TO "shd_app";

--> statement-breakpoint

-- ============================================================================
-- 7. RPC `revoke_student_career_consent(p_caller_token_hash, p_reason)`
-- ============================================================================

CREATE OR REPLACE FUNCTION public.revoke_student_career_consent(
  p_caller_token_hash varchar(64),
  p_reason text DEFAULT 'Học viên chủ động rút lại đồng ý qua Trung tâm Quyền riêng tư'
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_visitor_id uuid;
  v_visitor_learner_id uuid;
  v_ip_hash varchar(64);
  v_learner_id uuid;
  v_lead_id uuid;
  v_consent_text_id uuid;
  v_now timestamptz := clock_timestamp();
  v_clean_reason text;
BEGIN
  SELECT v.id, v.learner_id, v.ip_hash
  INTO v_visitor_id, v_visitor_learner_id, v_ip_hash
  FROM public.visitors v
  WHERE v.visitor_token_hash = p_caller_token_hash
  LIMIT 1;

  IF v_visitor_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Visitor does not exist' USING ERRCODE = '28000';
  END IF;

  v_learner_id := COALESCE(
    v_visitor_learner_id,
    (
      SELECT ea.learner_id
      FROM public.exam_attempts ea
      WHERE ea.visitor_id = v_visitor_id
        AND ea.learner_id IS NOT NULL
      ORDER BY ea.started_at DESC
      LIMIT 1
    )
  );

  IF v_learner_id IS NULL THEN
    RAISE EXCEPTION 'PRECONDITION_FAILED: Phiên hiện tại chưa có hồ sơ xác thực đồng ý dữ liệu' USING ERRCODE = '22000';
  END IF;

  v_clean_reason := COALESCE(
    NULLIF(left(btrim(COALESCE(p_reason, '')), 500), ''),
    'Học viên chủ động rút lại đồng ý tư vấn/tiếp thị (Luật 91/2025/QH15)'
  );

  SELECT ct.id INTO v_consent_text_id
  FROM public.consent_texts ct
  JOIN public.consent_purposes cp ON cp.id = ct.purpose_id
  WHERE cp.code = 'shd_career'
    AND ct.target_audience = 'learner'
  ORDER BY ct.version_number DESC, ct.published_at DESC
  LIMIT 1;

  IF v_consent_text_id IS NULL THEN
    RAISE EXCEPTION 'PRECONDITION_FAILED: Consent text shd_career is not configured' USING ERRCODE = '22000';
  END IF;

  INSERT INTO public.consents (
    learner_id,
    consent_text_id,
    given_by_guardian_id,
    action,
    capture_method,
    user_ip_hash,
    recorded_at
  ) VALUES (
    v_learner_id,
    v_consent_text_id,
    NULL,
    'revoked',
    'learner_privacy_center',
    v_ip_hash,
    v_now
  );

  UPDATE public.leads
  SET marketing_opt_out_at = COALESCE(marketing_opt_out_at, v_now)
  WHERE learner_id = v_learner_id
  RETURNING id INTO v_lead_id;

  IF v_lead_id IS NOT NULL THEN
    INSERT INTO public.lead_signals (lead_id, signal_type, signal_weight, metadata)
    VALUES (
      v_lead_id,
      'consent_revoked',
      0.00,
      jsonb_build_object(
        'source', 'learner_privacy_center',
        'reason', v_clean_reason,
        'revokedAt', v_now
      )
    );
  END IF;

  INSERT INTO public.data_requests (
    learner_id,
    request_type,
    status,
    requested_at,
    completed_at
  ) VALUES (
    v_learner_id,
    'revoke_consent',
    'completed',
    v_now,
    v_now
  );

  INSERT INTO public.audit_logs (
    staff_user_id,
    action,
    target_entity,
    target_entity_id,
    ip_hash,
    details,
    created_at
  ) VALUES (
    NULL,
    'LEARNER_REVOKE_CONSENT',
    'learners',
    v_learner_id,
    v_ip_hash,
    v_clean_reason,
    v_now
  );

  RETURN jsonb_build_object(
    'revoked', true,
    'purposeCode', 'shd_career',
    'revokedAt', v_now
  );
END;
$$;

ALTER FUNCTION public.revoke_student_career_consent(varchar, text) OWNER TO "shd_auth_admin";
REVOKE ALL ON FUNCTION public.revoke_student_career_consent(varchar, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.revoke_student_career_consent(varchar, text) TO "shd_app";

--> statement-breakpoint

-- ============================================================================
-- 8. RPC `redeem_gift_code_for_visitor(p_caller_token_hash, p_code)`
-- ============================================================================

CREATE OR REPLACE FUNCTION public.redeem_gift_code_for_visitor(
  p_caller_token_hash varchar(64),
  p_code varchar(50)
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_visitor_id uuid;
  v_visitor_learner_id uuid;
  v_learner_id uuid;
  v_normalized_code varchar(50);
  v_gift record;
  v_exists boolean;
  v_now timestamptz := clock_timestamp();
  v_expires_at timestamptz;
  v_redemption_id uuid;
BEGIN
  SELECT v.id, v.learner_id
  INTO v_visitor_id, v_visitor_learner_id
  FROM public.visitors v
  WHERE v.visitor_token_hash = p_caller_token_hash
  LIMIT 1;

  IF v_visitor_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Visitor does not exist' USING ERRCODE = '28000';
  END IF;

  v_normalized_code := upper(btrim(COALESCE(p_code, '')));
  IF length(v_normalized_code) < 3 THEN
    RETURN jsonb_build_object('redeemed', false, 'status', 'INVALID');
  END IF;

  v_learner_id := COALESCE(
    v_visitor_learner_id,
    (
      SELECT ea.learner_id
      FROM public.exam_attempts ea
      WHERE ea.visitor_id = v_visitor_id
        AND ea.learner_id IS NOT NULL
      ORDER BY ea.started_at DESC
      LIMIT 1
    )
  );

  UPDATE public.gift_codes
  SET used_count = used_count + 1,
      updated_at = v_now
  WHERE code = v_normalized_code
    AND is_active = true
    AND (expires_at IS NULL OR expires_at > v_now)
    AND used_count < max_uses
  RETURNING code, description, days_granted
  INTO v_gift;

  IF v_gift.code IS NOT NULL THEN
    v_expires_at := v_now + make_interval(days => v_gift.days_granted);
    INSERT INTO public.gift_code_redemptions (
      gift_code,
      visitor_id,
      learner_id,
      days_granted,
      status,
      redeemed_at,
      expires_at
    ) VALUES (
      v_gift.code,
      v_visitor_id,
      v_learner_id,
      v_gift.days_granted,
      'active',
      v_now,
      v_expires_at
    )
    RETURNING id INTO v_redemption_id;

    RETURN jsonb_build_object(
      'redeemed', true,
      'status', 'REDEEMED',
      'redemptionId', v_redemption_id,
      'giftCode', v_gift.code,
      'description', v_gift.description,
      'daysGranted', v_gift.days_granted,
      'redeemedAt', v_now,
      'expiresAt', v_expires_at
    );
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.gift_codes WHERE code = v_normalized_code
  ) INTO v_exists;

  IF NOT v_exists THEN
    RETURN jsonb_build_object('redeemed', false, 'status', 'NOT_FOUND');
  END IF;

  RETURN jsonb_build_object('redeemed', false, 'status', 'EXPIRED');
END;
$$;

ALTER FUNCTION public.redeem_gift_code_for_visitor(varchar, varchar) OWNER TO "shd_privacy_admin";
REVOKE ALL ON FUNCTION public.redeem_gift_code_for_visitor(varchar, varchar) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.redeem_gift_code_for_visitor(varchar, varchar) TO "shd_app";
