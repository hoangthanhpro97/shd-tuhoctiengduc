-- Migration: 0041_lead_lifecycle_and_consent_controls.sql
-- WP10 (M08.01-M08.05 Lead Lifecycle "Khong Bo Sot" /leads): Additive-only, non-destructive, 0 bang moi.
-- Bao toan 100% du lieu hien huu (31 de thi, 1678 cau hoi, 1678 answer_keys), INV-34 va INV-40.

-- 1. Mo rong bang leads cho 5 nhom vong doi (+ unclassified), phan tang & kiem soat consent
ALTER TABLE "leads"
  ADD COLUMN IF NOT EXISTS "lifecycle_group" varchar(32) NOT NULL DEFAULT 'unclassified',
  ADD COLUMN IF NOT EXISTS "lifecycle_tier" varchar(16) NOT NULL DEFAULT 'warm',
  ADD COLUMN IF NOT EXISTS "expected_graduation_year" integer,
  ADD COLUMN IF NOT EXISTS "has_relatives_in_germany" boolean,
  ADD COLUMN IF NOT EXISTS "tier_updated_at" timestamptz,
  ADD COLUMN IF NOT EXISTS "marketing_opt_out_at" timestamptz;

UPDATE "leads"
SET "lifecycle_tier" = "lead_temperature"
WHERE "lifecycle_tier" IS DISTINCT FROM "lead_temperature"
  AND "lead_temperature" IN ('hot', 'warm', 'nurture');

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_leads_lifecycle_group'
  ) THEN
    ALTER TABLE "leads"
      ADD CONSTRAINT "chk_leads_lifecycle_group"
      CHECK (
        "lifecycle_group" IN (
          'seed_under18',
          'ausbildung_ready',
          'university_18b',
          'skilled_worker_18b',
          'general_referral',
          'unclassified'
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_leads_lifecycle_tier'
  ) THEN
    ALTER TABLE "leads"
      ADD CONSTRAINT "chk_leads_lifecycle_tier"
      CHECK ("lifecycle_tier" IN ('hot', 'warm', 'nurture'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_leads_expected_graduation_year'
  ) THEN
    ALTER TABLE "leads"
      ADD CONSTRAINT "chk_leads_expected_graduation_year"
      CHECK (
        "expected_graduation_year" IS NULL
        OR ("expected_graduation_year" BETWEEN 1980 AND 2100)
      );
  END IF;
END;
$$;

-- 2. Index phuc vu phan trang & loc vong doi/consent tren leads va lead_signals
CREATE INDEX IF NOT EXISTS "idx_leads_lifecycle_filter"
  ON "leads" ("lifecycle_tier", "lifecycle_group", "created_at" DESC);

CREATE INDEX IF NOT EXISTS "idx_leads_optout_created"
  ON "leads" ("marketing_opt_out_at", "created_at" DESC);

CREATE INDEX IF NOT EXISTS "idx_lead_signals_lead_captured"
  ON "lead_signals" ("lead_id", "captured_at" DESC);

--> statement-breakpoint

-- 3. Mo rong chk_lead_signals_signal_type cho cap nhat vong doi, thu hoi consent & trang thai guardian
ALTER TABLE "lead_signals"
  DROP CONSTRAINT IF EXISTS "chk_lead_signals_signal_type";

ALTER TABLE "lead_signals"
  ADD CONSTRAINT "chk_lead_signals_signal_type"
  CHECK (
    "signal_type" IN (
      'registered_1on1_test',
      'timeline_urgent_1m',
      'timeline_1_3m',
      'score_extreme_low',
      'score_near_pass',
      'goal_ausbildung_18b',
      'full_exam_completed',
      'multiple_replays',
      'lifecycle_manual_update',
      'consent_revoked',
      'guardian_status_updated'
    )
  );

--> statement-breakpoint

-- 4. Cap nhat upsert_learner_lead voi cac truong vong doi tuy chon (khong suy dien neu thieu du lieu)
DROP FUNCTION IF EXISTS upsert_learner_lead(varchar, uuid, uuid, text);

CREATE OR REPLACE FUNCTION upsert_learner_lead(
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

ALTER FUNCTION upsert_learner_lead(varchar, uuid, uuid, text, integer, integer, boolean) OWNER TO shd_auth_admin;
REVOKE ALL ON FUNCTION upsert_learner_lead(varchar, uuid, uuid, text, integer, integer, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION upsert_learner_lead(varchar, uuid, uuid, text, integer, integer, boolean) TO shd_app;

--> statement-breakpoint

-- 5. Cac ham SECURITY DEFINER cho Admin M08 thao tac tren leads/lead_signals/consents/guardians (bao toan INV-34)
CREATE OR REPLACE FUNCTION update_lead_lifecycle(
  p_lead_id uuid,
  p_lifecycle_tier varchar(16),
  p_lifecycle_group varchar(32) DEFAULT NULL,
  p_reason text DEFAULT NULL,
  p_actor_email varchar(160) DEFAULT 'admin@shd.edu.vn'
) RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_updated_at timestamptz := clock_timestamp();
  v_next_group varchar(32);
BEGIN
  IF p_lifecycle_tier NOT IN ('hot', 'warm', 'nurture') THEN
    RAISE EXCEPTION 'INVALID_ARGUMENT: lifecycle_tier không hợp lệ (%)' , p_lifecycle_tier USING ERRCODE = '22000';
  END IF;

  SELECT CASE
    WHEN p_lifecycle_group IS NOT NULL THEN p_lifecycle_group
    ELSE lifecycle_group
  END
  INTO v_next_group
  FROM leads
  WHERE id = p_lead_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Lead không tồn tại' USING ERRCODE = 'P0002';
  END IF;

  IF v_next_group NOT IN (
    'seed_under18',
    'ausbildung_ready',
    'university_18b',
    'skilled_worker_18b',
    'general_referral',
    'unclassified'
  ) THEN
    RAISE EXCEPTION 'INVALID_ARGUMENT: lifecycle_group không hợp lệ (%)' , v_next_group USING ERRCODE = '22000';
  END IF;

  UPDATE leads
  SET
    lead_temperature = p_lifecycle_tier,
    lifecycle_tier = p_lifecycle_tier,
    lifecycle_group = v_next_group,
    last_temperature_calculated_at = v_updated_at,
    tier_updated_at = v_updated_at
  WHERE id = p_lead_id;

  INSERT INTO lead_signals (lead_id, signal_type, signal_weight, metadata)
  VALUES (
    p_lead_id,
    'lifecycle_manual_update',
    1.00,
    jsonb_build_object(
      'lifecycleTier', p_lifecycle_tier,
      'lifecycleGroup', v_next_group,
      'reason', COALESCE(NULLIF(btrim(p_reason), ''), 'Manual lifecycle review'),
      'actorEmail', COALESCE(NULLIF(btrim(p_actor_email), ''), 'admin@shd.edu.vn')
    )
  );

  RETURN v_updated_at;
END;
$$;

ALTER FUNCTION update_lead_lifecycle(uuid, varchar, varchar, text, varchar) OWNER TO shd_auth_admin;
REVOKE ALL ON FUNCTION update_lead_lifecycle(uuid, varchar, varchar, text, varchar) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION update_lead_lifecycle(uuid, varchar, varchar, text, varchar) TO shd_staff_api;

CREATE OR REPLACE FUNCTION revoke_lead_marketing_consent(
  p_lead_id uuid,
  p_reason text DEFAULT 'Học viên yêu cầu thu hồi đồng ý tiếp thị',
  p_actor_email varchar(160) DEFAULT 'dpo@shd.edu.vn'
) RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_learner_id uuid;
  v_consent_text_id uuid;
  v_revoked_at timestamptz := clock_timestamp();
BEGIN
  SELECT learner_id INTO v_learner_id
  FROM leads
  WHERE id = p_lead_id;

  IF v_learner_id IS NULL THEN
    RAISE EXCEPTION 'NOT_FOUND: Lead không tồn tại' USING ERRCODE = 'P0002';
  END IF;

  SELECT ct.id INTO v_consent_text_id
  FROM consent_texts ct
  JOIN consent_purposes cp ON cp.id = ct.purpose_id
  WHERE cp.code = 'shd_career'
    AND ct.target_audience = 'learner'
  ORDER BY ct.version_number DESC
  LIMIT 1;

  IF v_consent_text_id IS NULL THEN
    SELECT id INTO v_consent_text_id
    FROM consent_texts
    ORDER BY published_at DESC
    LIMIT 1;
  END IF;

  IF v_consent_text_id IS NOT NULL THEN
    INSERT INTO consents (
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
      'admin_revocation',
      NULL,
      v_revoked_at
    );
  END IF;

  UPDATE leads
  SET marketing_opt_out_at = v_revoked_at
  WHERE learner_id = v_learner_id;

  INSERT INTO lead_signals (lead_id, signal_type, signal_weight, metadata)
  VALUES (
    p_lead_id,
    'consent_revoked',
    0.00,
    jsonb_build_object(
      'reason', COALESCE(NULLIF(btrim(p_reason), ''), 'Admin/DPO revoked marketing consent'),
      'actorEmail', COALESCE(NULLIF(btrim(p_actor_email), ''), 'dpo@shd.edu.vn'),
      'revokedAt', v_revoked_at
    )
  );

  RETURN v_revoked_at;
END;
$$;

ALTER FUNCTION revoke_lead_marketing_consent(uuid, text, varchar) OWNER TO shd_auth_admin;
REVOKE ALL ON FUNCTION revoke_lead_marketing_consent(uuid, text, varchar) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION revoke_lead_marketing_consent(uuid, text, varchar) TO shd_staff_api;

CREATE OR REPLACE FUNCTION update_guardian_verification_status(
  p_lead_id uuid,
  p_status varchar(32),
  p_actor_email varchar(160) DEFAULT 'dpo@shd.edu.vn'
) RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_learner_id uuid;
  v_updated_at timestamptz := clock_timestamp();
BEGIN
  IF p_status NOT IN ('pending', 'approved', 'rejected', 'expired') THEN
    RAISE EXCEPTION 'INVALID_ARGUMENT: Trạng thái phụ huynh không hợp lệ (%)' , p_status USING ERRCODE = '22000';
  END IF;

  SELECT learner_id INTO v_learner_id
  FROM leads
  WHERE id = p_lead_id;

  IF v_learner_id IS NULL THEN
    RAISE EXCEPTION 'NOT_FOUND: Lead không tồn tại' USING ERRCODE = 'P0002';
  END IF;

  UPDATE guardians
  SET
    verification_status = p_status,
    verified_at = CASE WHEN p_status = 'approved' THEN v_updated_at ELSE NULL END
  WHERE learner_id = v_learner_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Hồ sơ phụ huynh không tồn tại cho học viên này' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO lead_signals (lead_id, signal_type, signal_weight, metadata)
  VALUES (
    p_lead_id,
    'guardian_status_updated',
    1.00,
    jsonb_build_object(
      'status', p_status,
      'actorEmail', COALESCE(NULLIF(btrim(p_actor_email), ''), 'dpo@shd.edu.vn')
    )
  );

  RETURN v_updated_at;
END;
$$;

ALTER FUNCTION update_guardian_verification_status(uuid, varchar, varchar) OWNER TO shd_auth_admin;
REVOKE ALL ON FUNCTION update_guardian_verification_status(uuid, varchar, varchar) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION update_guardian_verification_status(uuid, varchar, varchar) TO shd_staff_api;

--> statement-breakpoint

-- 6. Mo rong chk_admin_audit_logs_action va quyen doc/enqueue crm_outbox cho shd_staff_api
GRANT SELECT ON TABLE "crm_outbox" TO shd_staff_api;
GRANT EXECUTE ON FUNCTION enqueue_crm_event(varchar, uuid, varchar, jsonb) TO shd_staff_api;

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
