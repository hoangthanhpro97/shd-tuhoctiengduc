-- Rollback script for Migration 0047_li_biz_01b_attribution_cost_pql.sql
-- Đưa DB trở về đúng trạng thái cuối Migration 0046 trên môi trường kiểm thử cô lập,
-- bảo toàn shd_analytics_owner (0 quyền CREATE sau khi hoàn tất), INV-34 và INV-40.

GRANT CREATE ON SCHEMA public TO "shd_analytics_owner";

DROP FUNCTION IF EXISTS public.delete_marketing_cost_entry(uuid);
DROP FUNCTION IF EXISTS public.upsert_marketing_cost_entry(
  uuid, varchar, varchar, varchar, varchar, varchar, varchar, varchar, bigint, text, varchar
);
DROP FUNCTION IF EXISTS public.record_lead_attribution(
  varchar, uuid, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar
);
DROP FUNCTION IF EXISTS public.record_visitor_attribution(
  varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar
);

-- Khôi phục nguyên bản upsert_learner_lead từ Migration 0041
CREATE OR REPLACE FUNCTION public.upsert_learner_lead(
  p_caller_token_hash varchar(64),
  p_attempt_id uuid,
  p_learner_id uuid,
  p_learning_target text DEFAULT 'B1',
  p_birth_year integer DEFAULT NULL,
  p_expected_graduation_year integer DEFAULT NULL,
  p_has_relatives_in_germany boolean DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_visitor_id uuid;
  v_age_group varchar(32);
  v_age integer;
  v_lifecycle_group varchar(32);
  v_target text;
  v_goal_code varchar(32);
  v_temperature varchar(16);
  v_goal_id uuid;
  v_persona_id uuid;
  v_attempts_count integer;
  v_lead_id uuid;
BEGIN
  SELECT id INTO v_visitor_id
  FROM visitors
  WHERE visitor_token_hash = p_caller_token_hash;

  IF v_visitor_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Visitor does not exist' USING ERRCODE = '28000';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM exam_attempts WHERE id = p_attempt_id AND visitor_id = v_visitor_id
  ) THEN
    RAISE EXCEPTION 'FORBIDDEN: Attempt does not belong to visitor' USING ERRCODE = '42501';
  END IF;

  SELECT age_group INTO v_age_group
  FROM learners
  WHERE id = p_learner_id;

  IF v_age_group IS NULL THEN
    RAISE EXCEPTION 'NOT_FOUND: Learner does not exist' USING ERRCODE = 'P0002';
  END IF;

  IF p_birth_year IS NOT NULL AND p_birth_year BETWEEN 1900 AND EXTRACT(YEAR FROM clock_timestamp())::integer THEN
    v_age := EXTRACT(YEAR FROM clock_timestamp())::integer - p_birth_year;
  ELSE
    v_age := NULL;
  END IF;

  IF v_age_group = 'student_under18' OR (v_age IS NOT NULL AND v_age < 18) THEN
    v_lifecycle_group := 'seed_under18';
  ELSIF v_age IS NULL THEN
    v_lifecycle_group := 'unclassified';
  ELSIF v_age > 35 OR v_age_group = 'parent' THEN
    v_lifecycle_group := 'general_referral';
  ELSIF v_age_group = 'university' THEN
    v_lifecycle_group := 'university_18b';
  ELSIF v_age BETWEEN 18 AND 24 THEN
    v_lifecycle_group := 'ausbildung_ready';
  ELSIF v_age BETWEEN 25 AND 35 THEN
    v_lifecycle_group := 'skilled_worker_18b';
  ELSE
    v_lifecycle_group := 'unclassified';
  END IF;

  v_target := lower(btrim(COALESCE(p_learning_target, '')));
  IF v_lifecycle_group = 'seed_under18' THEN
    v_goal_code := 'certificate';
    v_temperature := 'nurture';
  ELSIF v_target LIKE '%ausbildung%' OR v_target LIKE '%du hoc%' OR v_target LIKE '%học nghề%' OR v_target LIKE '%nghe%' OR v_target LIKE '%nghề%' THEN
    v_goal_code := 'ausbildung';
    v_temperature := 'hot';
  ELSIF v_target LIKE '%18b%' OR v_target LIKE '%lao dong%' OR v_target LIKE '%động%' OR v_target LIKE '%lam viec%' OR v_target LIKE '%làm việc%' THEN
    v_goal_code := 'career_18b';
    v_temperature := 'hot';
  ELSIF v_target LIKE '%cap toc%' OR v_target LIKE '%cấp tốc%' OR v_target LIKE '%intensive%' THEN
    v_goal_code := 'intensive';
    v_temperature := 'warm';
  ELSE
    v_goal_code := 'certificate';
    v_temperature := 'warm';
  END IF;

  SELECT id INTO v_goal_id
  FROM learning_goals
  WHERE code = v_goal_code
  LIMIT 1;

  IF v_goal_id IS NULL THEN
    SELECT id INTO v_goal_id FROM learning_goals ORDER BY is_active DESC, code ASC LIMIT 1;
  END IF;

  SELECT id INTO v_persona_id
  FROM persona_types
  WHERE code = v_age_group
  LIMIT 1;

  IF v_persona_id IS NULL THEN
    SELECT id INTO v_persona_id FROM persona_types ORDER BY is_active DESC, code ASC LIMIT 1;
  END IF;

  SELECT GREATEST(COUNT(*)::integer, 1)
  INTO v_attempts_count
  FROM exam_attempts
  WHERE visitor_id = v_visitor_id OR learner_id = p_learner_id;

  INSERT INTO leads (
    learner_id,
    latest_attempt_id,
    learning_goal_id,
    exam_timeline,
    persona_type_id,
    lead_temperature,
    lifecycle_group,
    lifecycle_tier,
    expected_graduation_year,
    has_relatives_in_germany,
    total_attempts_count,
    last_temperature_calculated_at,
    tier_updated_at
  ) VALUES (
    p_learner_id,
    p_attempt_id,
    v_goal_id,
    '1_3m',
    v_persona_id,
    v_temperature,
    v_lifecycle_group,
    v_temperature,
    p_expected_graduation_year,
    p_has_relatives_in_germany,
    v_attempts_count,
    clock_timestamp(),
    clock_timestamp()
  )
  ON CONFLICT (learner_id) DO UPDATE SET
    latest_attempt_id = EXCLUDED.latest_attempt_id,
    learning_goal_id = EXCLUDED.learning_goal_id,
    persona_type_id = EXCLUDED.persona_type_id,
    lead_temperature = CASE
      WHEN leads.lead_temperature = 'hot' OR EXCLUDED.lead_temperature = 'hot' THEN 'hot'
      ELSE EXCLUDED.lead_temperature
    END,
    lifecycle_tier = CASE
      WHEN leads.lifecycle_tier = 'hot' OR EXCLUDED.lifecycle_tier = 'hot' THEN 'hot'
      ELSE EXCLUDED.lifecycle_tier
    END,
    lifecycle_group = CASE
      WHEN EXCLUDED.lifecycle_group <> 'unclassified' THEN EXCLUDED.lifecycle_group
      ELSE leads.lifecycle_group
    END,
    expected_graduation_year = COALESCE(EXCLUDED.expected_graduation_year, leads.expected_graduation_year),
    has_relatives_in_germany = COALESCE(EXCLUDED.has_relatives_in_germany, leads.has_relatives_in_germany),
    total_attempts_count = GREATEST(leads.total_attempts_count, EXCLUDED.total_attempts_count),
    last_temperature_calculated_at = clock_timestamp(),
    tier_updated_at = clock_timestamp()
  RETURNING id INTO v_lead_id;

  RETURN v_lead_id;
END;
$$;

ALTER FUNCTION public.upsert_learner_lead(varchar, uuid, uuid, text, integer, integer, boolean) OWNER TO "shd_auth_admin";
REVOKE ALL ON FUNCTION public.upsert_learner_lead(varchar, uuid, uuid, text, integer, integer, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.upsert_learner_lead(varchar, uuid, uuid, text, integer, integer, boolean) TO "shd_app";

-- Khôi phục nguyên bản View `v_staff_visitor_analytics` từ Migration 0044
DROP VIEW IF EXISTS "v_staff_visitor_analytics";
CREATE VIEW "v_staff_visitor_analytics" WITH (security_barrier = true) AS
SELECT
  v.id AS visitor_id,
  v.first_seen_at,
  v.last_active_at,
  (v.first_seen_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS first_seen_day_vn,
  (v.last_active_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS last_active_day_vn
FROM visitors v;

ALTER VIEW "v_staff_visitor_analytics" OWNER TO "shd_analytics_owner";
REVOKE ALL ON TABLE "v_staff_visitor_analytics" FROM PUBLIC, "shd_app", "shd_worker";
GRANT SELECT ON TABLE "v_staff_visitor_analytics" TO "shd_staff_api", "shd_readonly";

-- Khôi phục nguyên bản View `v_staff_learning_event_analytics` từ Migration 0046
DROP VIEW IF EXISTS "v_staff_learning_event_analytics";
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

ALTER VIEW "v_staff_learning_event_analytics" OWNER TO "shd_analytics_owner";
REVOKE ALL ON TABLE "v_staff_learning_event_analytics" FROM PUBLIC, "shd_app", "shd_worker";
GRANT SELECT ON TABLE "v_staff_learning_event_analytics" TO "shd_staff_api", "shd_readonly";

REVOKE CREATE ON SCHEMA public FROM "shd_analytics_owner";

-- Thu hồi các column SELECT đã cấp ở 0047
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'shd_analytics_owner') THEN
    REVOKE SELECT (
      first_utm_source, first_utm_medium, first_utm_campaign, first_utm_content,
      first_landing_page, last_utm_source, last_utm_medium, last_utm_campaign,
      trigger_content_slug, channel_group, device_type, data_origin
    ) ON TABLE "visitors" FROM "shd_analytics_owner";
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'shd_auth_admin') THEN
    REVOKE SELECT (
      first_utm_source, first_utm_medium, first_utm_campaign, first_utm_content,
      first_landing_page, last_utm_source, last_utm_medium, last_utm_campaign,
      trigger_content_slug, channel_group, device_type, data_origin
    ) ON TABLE "visitors" FROM "shd_auth_admin";
    REVOKE SELECT (version_id) ON TABLE "exam_attempts" FROM "shd_auth_admin";
    REVOKE SELECT ON TABLE "exam_versions" FROM "shd_auth_admin";
    REVOKE SELECT ON TABLE "exams" FROM "shd_auth_admin";
  END IF;
END $$;

DROP TABLE IF EXISTS "marketing_cost_ledger";

DELETE FROM "admin_audit_logs"
WHERE "action" IN ('CREATE_MARKETING_COST', 'UPDATE_MARKETING_COST', 'DELETE_MARKETING_COST');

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
      'UPDATE_LEAD_LIFECYCLE',
      'REVOKE_LEAD_CONSENT',
      'UPDATE_GUARDIAN_STATUS',
      'REVEAL_PHONE_RATE_LIMITED',
      'CREATE_GIFT_CODE',
      'UPDATE_GIFT_CODE'
    )
  );

DROP INDEX IF EXISTS "idx_leads_campaign_trigger";
DROP INDEX IF EXISTS "idx_leads_origin_channel_created";
ALTER TABLE "leads" DROP CONSTRAINT IF EXISTS "chk_leads_data_origin";
ALTER TABLE "leads" DROP CONSTRAINT IF EXISTS "chk_leads_device_type";
ALTER TABLE "leads" DROP CONSTRAINT IF EXISTS "chk_leads_channel_group";
ALTER TABLE "leads"
  DROP COLUMN IF EXISTS "data_origin",
  DROP COLUMN IF EXISTS "device_type",
  DROP COLUMN IF EXISTS "channel_group",
  DROP COLUMN IF EXISTS "trigger_content_slug",
  DROP COLUMN IF EXISTS "last_utm_campaign",
  DROP COLUMN IF EXISTS "last_utm_medium",
  DROP COLUMN IF EXISTS "last_utm_source",
  DROP COLUMN IF EXISTS "first_landing_page",
  DROP COLUMN IF EXISTS "first_utm_content",
  DROP COLUMN IF EXISTS "first_utm_campaign",
  DROP COLUMN IF EXISTS "first_utm_medium",
  DROP COLUMN IF EXISTS "first_utm_source";

DROP INDEX IF EXISTS "idx_visitors_first_utm_campaign";
DROP INDEX IF EXISTS "idx_visitors_origin_channel_first_seen";
ALTER TABLE "visitors" DROP CONSTRAINT IF EXISTS "chk_visitors_data_origin";
ALTER TABLE "visitors" DROP CONSTRAINT IF EXISTS "chk_visitors_device_type";
ALTER TABLE "visitors" DROP CONSTRAINT IF EXISTS "chk_visitors_channel_group";
ALTER TABLE "visitors"
  DROP COLUMN IF EXISTS "data_origin",
  DROP COLUMN IF EXISTS "device_type",
  DROP COLUMN IF EXISTS "channel_group",
  DROP COLUMN IF EXISTS "trigger_content_slug",
  DROP COLUMN IF EXISTS "last_utm_campaign",
  DROP COLUMN IF EXISTS "last_utm_medium",
  DROP COLUMN IF EXISTS "last_utm_source",
  DROP COLUMN IF EXISTS "first_landing_page",
  DROP COLUMN IF EXISTS "first_utm_content",
  DROP COLUMN IF EXISTS "first_utm_campaign",
  DROP COLUMN IF EXISTS "first_utm_medium",
  DROP COLUMN IF EXISTS "first_utm_source";

DELETE FROM "__shd_migrations" WHERE "name" = '0047_li_biz_01b_attribution_cost_pql.sql';
