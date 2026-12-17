-- Migration: 0047_li_biz_01b_attribution_cost_pql.sql
-- LI-BIZ-01B:
--   1. M12.01 UTM Dual-Touch (First/Last Touch), channel_group, device_type, trigger_content_slug & data_origin
--      trên `visitors`, `leads` và Security Barrier Views (`v_staff_visitor_analytics`, `v_staff_learning_event_analytics`).
--   2. Bảng `marketing_cost_ledger` (Sổ chi phí chiến dịch & vận hành 3 tầng CPL) + RPC SECURITY DEFINER
--      tuân thủ nghiêm INV-34 (Zero-Direct-Write) & INV-40 (Zero direct PII access).
--   3. Mở rộng `chk_admin_audit_logs_action` cho thao tác Sổ chi phí (`CREATE/UPDATE/DELETE_MARKETING_COST`).
-- Nguyên tắc: Additive-only + Privacy-by-Design; không sửa migrations 0000-0046.

-- ============================================================================
-- 1. MỞ RỘNG `visitors` CHO DUAL-TOUCH ATTRIBUTION & DATA ORIGIN ISOLATION
-- ============================================================================

ALTER TABLE "visitors"
  ADD COLUMN IF NOT EXISTS "first_utm_source" varchar(128),
  ADD COLUMN IF NOT EXISTS "first_utm_medium" varchar(128),
  ADD COLUMN IF NOT EXISTS "first_utm_campaign" varchar(128),
  ADD COLUMN IF NOT EXISTS "first_utm_content" varchar(128),
  ADD COLUMN IF NOT EXISTS "first_landing_page" varchar(255),
  ADD COLUMN IF NOT EXISTS "last_utm_source" varchar(128),
  ADD COLUMN IF NOT EXISTS "last_utm_medium" varchar(128),
  ADD COLUMN IF NOT EXISTS "last_utm_campaign" varchar(128),
  ADD COLUMN IF NOT EXISTS "trigger_content_slug" varchar(128),
  ADD COLUMN IF NOT EXISTS "channel_group" varchar(32) NOT NULL DEFAULT 'direct',
  ADD COLUMN IF NOT EXISTS "device_type" varchar(16),
  ADD COLUMN IF NOT EXISTS "data_origin" varchar(24) NOT NULL DEFAULT 'legacy_unclassified';

--> statement-breakpoint

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_visitors_channel_group'
      AND conrelid = 'public.visitors'::regclass
  ) THEN
    ALTER TABLE "visitors"
      ADD CONSTRAINT "chk_visitors_channel_group"
      CHECK ("channel_group" IN ('organic_seo', 'organic_geo', 'paid_ads', 'social_organic', 'referral', 'direct'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_visitors_device_type'
      AND conrelid = 'public.visitors'::regclass
  ) THEN
    ALTER TABLE "visitors"
      ADD CONSTRAINT "chk_visitors_device_type"
      CHECK ("device_type" IS NULL OR "device_type" IN ('mobile', 'desktop', 'tablet'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_visitors_data_origin'
      AND conrelid = 'public.visitors'::regclass
  ) THEN
    ALTER TABLE "visitors"
      ADD CONSTRAINT "chk_visitors_data_origin"
      CHECK ("data_origin" IN ('production', 'demo', 'test', 'legacy_unclassified'));
  END IF;
END $$;

--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "idx_visitors_origin_channel_first_seen"
  ON "visitors" ("data_origin", "channel_group", "first_seen_at" DESC);

CREATE INDEX IF NOT EXISTS "idx_visitors_first_utm_campaign"
  ON "visitors" ("first_utm_campaign", "data_origin")
  WHERE "first_utm_campaign" IS NOT NULL;

--> statement-breakpoint

-- ============================================================================
-- 2. MỞ RỘNG `leads` CHO DUAL-TOUCH ATTRIBUTION & CONTENT-TO-LEAD
-- ============================================================================

ALTER TABLE "leads"
  ADD COLUMN IF NOT EXISTS "first_utm_source" varchar(128),
  ADD COLUMN IF NOT EXISTS "first_utm_medium" varchar(128),
  ADD COLUMN IF NOT EXISTS "first_utm_campaign" varchar(128),
  ADD COLUMN IF NOT EXISTS "first_utm_content" varchar(128),
  ADD COLUMN IF NOT EXISTS "first_landing_page" varchar(255),
  ADD COLUMN IF NOT EXISTS "last_utm_source" varchar(128),
  ADD COLUMN IF NOT EXISTS "last_utm_medium" varchar(128),
  ADD COLUMN IF NOT EXISTS "last_utm_campaign" varchar(128),
  ADD COLUMN IF NOT EXISTS "trigger_content_slug" varchar(128),
  ADD COLUMN IF NOT EXISTS "channel_group" varchar(32) NOT NULL DEFAULT 'direct',
  ADD COLUMN IF NOT EXISTS "device_type" varchar(16),
  ADD COLUMN IF NOT EXISTS "data_origin" varchar(24) NOT NULL DEFAULT 'legacy_unclassified';

--> statement-breakpoint

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_leads_channel_group'
      AND conrelid = 'public.leads'::regclass
  ) THEN
    ALTER TABLE "leads"
      ADD CONSTRAINT "chk_leads_channel_group"
      CHECK ("channel_group" IN ('organic_seo', 'organic_geo', 'paid_ads', 'social_organic', 'referral', 'direct'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_leads_device_type'
      AND conrelid = 'public.leads'::regclass
  ) THEN
    ALTER TABLE "leads"
      ADD CONSTRAINT "chk_leads_device_type"
      CHECK ("device_type" IS NULL OR "device_type" IN ('mobile', 'desktop', 'tablet'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_leads_data_origin'
      AND conrelid = 'public.leads'::regclass
  ) THEN
    ALTER TABLE "leads"
      ADD CONSTRAINT "chk_leads_data_origin"
      CHECK ("data_origin" IN ('production', 'demo', 'test', 'legacy_unclassified'));
  END IF;
END $$;

--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "idx_leads_origin_channel_created"
  ON "leads" ("data_origin", "channel_group", "created_at" DESC);

CREATE INDEX IF NOT EXISTS "idx_leads_campaign_trigger"
  ON "leads" ("first_utm_campaign", "last_utm_campaign", "trigger_content_slug");

--> statement-breakpoint

-- ============================================================================
-- 3. BẢNG SỔ CHI PHÍ CHIẾN DỊCH & VẬN HÀNH (`marketing_cost_ledger`) — INV-34
-- ============================================================================

CREATE TABLE IF NOT EXISTS "marketing_cost_ledger" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "period_month" varchar(7) NOT NULL,
  "period_start" date NOT NULL,
  "period_end" date NOT NULL,
  "data_origin" varchar(24) NOT NULL DEFAULT 'production',
  "cost_category" varchar(32) NOT NULL,
  "channel_group" varchar(32) NOT NULL DEFAULT 'paid_ads',
  "utm_campaign" varchar(128),
  "utm_source" varchar(128),
  "title" varchar(180) NOT NULL,
  "amount_vnd" bigint NOT NULL,
  "notes" text,
  "created_by" varchar(160) NOT NULL,
  "updated_by" varchar(160) NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "chk_mcl_period_month"
    CHECK ("period_month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  CONSTRAINT "chk_mcl_period_dates"
    CHECK ("period_end" >= "period_start"),
  CONSTRAINT "chk_mcl_data_origin"
    CHECK ("data_origin" IN ('production', 'demo', 'test', 'legacy_unclassified')),
  CONSTRAINT "chk_mcl_cost_category"
    CHECK ("cost_category" IN ('media_ads', 'content_seo', 'infra_ops', 'staff_ops', 'other_fixed')),
  CONSTRAINT "chk_mcl_channel_group"
    CHECK ("channel_group" IN ('organic_seo', 'organic_geo', 'paid_ads', 'social_organic', 'referral', 'direct', 'all_channels')),
  CONSTRAINT "chk_mcl_amount_vnd"
    CHECK ("amount_vnd" >= 0)
);

CREATE INDEX IF NOT EXISTS "idx_mcl_origin_period_category"
  ON "marketing_cost_ledger" ("data_origin", "period_month" DESC, "cost_category");

CREATE INDEX IF NOT EXISTS "idx_mcl_campaign_origin"
  ON "marketing_cost_ledger" ("utm_campaign", "data_origin")
  WHERE "utm_campaign" IS NOT NULL;

ALTER TABLE "marketing_cost_ledger" OWNER TO "shd_ledger_admin";
REVOKE ALL ON TABLE "marketing_cost_ledger" FROM PUBLIC, "shd_app", "shd_worker", "shd_staff_api", "shd_readonly";
GRANT SELECT ON TABLE "marketing_cost_ledger" TO "shd_staff_api", "shd_readonly";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "marketing_cost_ledger" TO "shd_ledger_admin";

--> statement-breakpoint

-- ============================================================================
-- 4. MỞ RỘNG AUDIT LOG ACTIONS CHO SỔ CHI PHÍ
-- ============================================================================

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
      'UPDATE_GIFT_CODE',
      'CREATE_MARKETING_COST',
      'UPDATE_MARKETING_COST',
      'DELETE_MARKETING_COST'
    )
  );

--> statement-breakpoint

-- ============================================================================
-- 5. CẬP NHẬT SECURITY BARRIER VIEWS (`shd_analytics_owner`, ZERO PII / PAYLOAD)
-- ============================================================================

GRANT SELECT (
  first_utm_source,
  first_utm_medium,
  first_utm_campaign,
  first_utm_content,
  first_landing_page,
  last_utm_source,
  last_utm_medium,
  last_utm_campaign,
  trigger_content_slug,
  channel_group,
  device_type,
  data_origin
) ON TABLE "visitors" TO "shd_analytics_owner";

--> statement-breakpoint

CREATE OR REPLACE VIEW "v_staff_visitor_analytics" WITH (security_barrier = true) AS
SELECT
  v.id AS visitor_id,
  v.first_seen_at,
  v.last_active_at,
  (v.first_seen_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS first_seen_day_vn,
  (v.last_active_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS last_active_day_vn,
  CASE
    WHEN v.data_origin IN ('production', 'demo', 'test') THEN v.data_origin
    ELSE 'legacy_unclassified'
  END AS data_origin,
  v.first_utm_source,
  v.first_utm_medium,
  v.first_utm_campaign,
  v.first_utm_content,
  v.first_landing_page,
  v.last_utm_source,
  v.last_utm_medium,
  v.last_utm_campaign,
  v.trigger_content_slug,
  CASE
    WHEN v.channel_group IN ('organic_seo', 'organic_geo', 'paid_ads', 'social_organic', 'referral', 'direct')
      THEN v.channel_group
    ELSE 'direct'
  END AS channel_group,
  CASE
    WHEN v.device_type IN ('mobile', 'desktop', 'tablet') THEN v.device_type
    ELSE NULL
  END AS device_type
FROM visitors v;

REVOKE ALL ON TABLE "v_staff_visitor_analytics" FROM PUBLIC, "shd_app", "shd_worker";
GRANT SELECT ON TABLE "v_staff_visitor_analytics" TO "shd_staff_api", "shd_readonly";

--> statement-breakpoint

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
  ) AS event_id,
  NULLIF(left(COALESCE(le.event_payload->>'firstUtmSource', ''), 128), '') AS first_utm_source,
  NULLIF(left(COALESCE(le.event_payload->>'firstUtmMedium', ''), 128), '') AS first_utm_medium,
  NULLIF(left(COALESCE(le.event_payload->>'firstUtmCampaign', ''), 128), '') AS first_utm_campaign,
  NULLIF(left(COALESCE(le.event_payload->>'firstUtmContent', ''), 128), '') AS first_utm_content,
  NULLIF(left(COALESCE(le.event_payload->>'firstLandingPage', ''), 255), '') AS first_landing_page,
  NULLIF(left(COALESCE(le.event_payload->>'lastUtmSource', ''), 128), '') AS last_utm_source,
  NULLIF(left(COALESCE(le.event_payload->>'lastUtmMedium', ''), 128), '') AS last_utm_medium,
  NULLIF(left(COALESCE(le.event_payload->>'lastUtmCampaign', ''), 128), '') AS last_utm_campaign,
  NULLIF(
    left(
      COALESCE(
        le.event_payload->>'triggerContentSlug',
        le.event_payload->>'examSlug',
        le.event_payload->>'slug',
        ''
      ),
      128
    ),
    ''
  ) AS trigger_content_slug,
  CASE
    WHEN (le.event_payload->>'channelGroup') IN ('organic_seo', 'organic_geo', 'paid_ads', 'social_organic', 'referral', 'direct')
      THEN (le.event_payload->>'channelGroup')
    ELSE NULL
  END AS channel_group,
  CASE
    WHEN COALESCE(le.event_payload->>'deviceType', le.event_payload->>'deviceClass') IN ('mobile', 'desktop', 'tablet')
      THEN COALESCE(le.event_payload->>'deviceType', le.event_payload->>'deviceClass')
    ELSE NULL
  END AS device_type,
  NULLIF(left(COALESCE(le.event_payload->>'pagePath', le.event_payload->>'targetPath', ''), 255), '') AS page_path
FROM learning_events le;

REVOKE ALL ON TABLE "v_staff_learning_event_analytics" FROM PUBLIC, "shd_app", "shd_worker";
GRANT SELECT ON TABLE "v_staff_learning_event_analytics" TO "shd_staff_api", "shd_readonly";

--> statement-breakpoint

-- ============================================================================
-- 6. SECURITY DEFINER RPCs CHO ATTRIBUTION (`shd_app`) & SỔ CHI PHÍ (`shd_staff_api`)
-- ============================================================================

GRANT SELECT (
  first_utm_source,
  first_utm_medium,
  first_utm_campaign,
  first_utm_content,
  first_landing_page,
  last_utm_source,
  last_utm_medium,
  last_utm_campaign,
  trigger_content_slug,
  channel_group,
  device_type,
  data_origin
) ON TABLE "visitors" TO "shd_auth_admin";

GRANT SELECT (id, visitor_id, version_id) ON TABLE "exam_attempts" TO "shd_auth_admin";
GRANT SELECT (id, exam_id) ON TABLE "exam_versions" TO "shd_auth_admin";
GRANT SELECT (id, slug) ON TABLE "exams" TO "shd_auth_admin";

--> statement-breakpoint

CREATE OR REPLACE FUNCTION public.record_visitor_attribution(
  p_visitor_token_hash varchar(64),
  p_data_origin varchar(24) DEFAULT 'test',
  p_first_utm_source varchar(128) DEFAULT NULL,
  p_first_utm_medium varchar(128) DEFAULT NULL,
  p_first_utm_campaign varchar(128) DEFAULT NULL,
  p_first_utm_content varchar(128) DEFAULT NULL,
  p_first_landing_page varchar(255) DEFAULT NULL,
  p_last_utm_source varchar(128) DEFAULT NULL,
  p_last_utm_medium varchar(128) DEFAULT NULL,
  p_last_utm_campaign varchar(128) DEFAULT NULL,
  p_trigger_content_slug varchar(128) DEFAULT NULL,
  p_channel_group varchar(32) DEFAULT NULL,
  p_device_type varchar(16) DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_visitor_id uuid;
  v_origin varchar(24);
  v_channel varchar(32);
  v_device varchar(16);
BEGIN
  IF p_visitor_token_hash IS NULL OR length(btrim(p_visitor_token_hash)) = 0 THEN
    RAISE EXCEPTION 'INVALID_ARGUMENT: visitor_token_hash is required' USING ERRCODE = '22000';
  END IF;

  v_origin := CASE
    WHEN p_data_origin IN ('production', 'demo', 'test', 'legacy_unclassified') THEN p_data_origin
    ELSE 'legacy_unclassified'
  END;

  v_channel := CASE
    WHEN p_channel_group IN ('organic_seo', 'organic_geo', 'paid_ads', 'social_organic', 'referral', 'direct')
      THEN p_channel_group
    ELSE 'direct'
  END;

  v_device := CASE
    WHEN p_device_type IN ('mobile', 'desktop', 'tablet') THEN p_device_type
    ELSE NULL
  END;

  INSERT INTO public.visitors (
    visitor_token_hash,
    first_seen_at,
    last_active_at,
    data_origin,
    first_utm_source,
    first_utm_medium,
    first_utm_campaign,
    first_utm_content,
    first_landing_page,
    last_utm_source,
    last_utm_medium,
    last_utm_campaign,
    trigger_content_slug,
    channel_group,
    device_type
  ) VALUES (
    p_visitor_token_hash,
    clock_timestamp(),
    clock_timestamp(),
    v_origin,
    NULLIF(left(btrim(COALESCE(p_first_utm_source, '')), 128), ''),
    NULLIF(left(btrim(COALESCE(p_first_utm_medium, '')), 128), ''),
    NULLIF(left(btrim(COALESCE(p_first_utm_campaign, '')), 128), ''),
    NULLIF(left(btrim(COALESCE(p_first_utm_content, '')), 128), ''),
    NULLIF(left(btrim(COALESCE(p_first_landing_page, '')), 255), ''),
    NULLIF(left(btrim(COALESCE(p_last_utm_source, '')), 128), ''),
    NULLIF(left(btrim(COALESCE(p_last_utm_medium, '')), 128), ''),
    NULLIF(left(btrim(COALESCE(p_last_utm_campaign, '')), 128), ''),
    NULLIF(left(btrim(COALESCE(p_trigger_content_slug, '')), 128), ''),
    v_channel,
    v_device
  )
  ON CONFLICT (visitor_token_hash) DO UPDATE SET
    last_active_at = clock_timestamp(),
    data_origin = CASE
      WHEN v_origin IN ('production', 'demo', 'test') AND public.visitors.data_origin = 'legacy_unclassified'
        THEN v_origin
      WHEN v_origin IN ('production', 'demo', 'test')
        THEN v_origin
      ELSE public.visitors.data_origin
    END,
    first_utm_source = CASE
      WHEN public.visitors.first_landing_page IS NULL AND public.visitors.first_utm_source IS NULL
        THEN NULLIF(left(btrim(COALESCE(p_first_utm_source, '')), 128), '')
      ELSE public.visitors.first_utm_source
    END,
    first_utm_medium = CASE
      WHEN public.visitors.first_landing_page IS NULL AND public.visitors.first_utm_source IS NULL
        THEN NULLIF(left(btrim(COALESCE(p_first_utm_medium, '')), 128), '')
      ELSE public.visitors.first_utm_medium
    END,
    first_utm_campaign = CASE
      WHEN public.visitors.first_landing_page IS NULL AND public.visitors.first_utm_source IS NULL
        THEN NULLIF(left(btrim(COALESCE(p_first_utm_campaign, '')), 128), '')
      ELSE public.visitors.first_utm_campaign
    END,
    first_utm_content = CASE
      WHEN public.visitors.first_landing_page IS NULL AND public.visitors.first_utm_source IS NULL
        THEN NULLIF(left(btrim(COALESCE(p_first_utm_content, '')), 128), '')
      ELSE public.visitors.first_utm_content
    END,
    first_landing_page = CASE
      WHEN public.visitors.first_landing_page IS NULL AND public.visitors.first_utm_source IS NULL
        THEN NULLIF(left(btrim(COALESCE(p_first_landing_page, '')), 255), '')
      ELSE public.visitors.first_landing_page
    END,
    channel_group = CASE
      WHEN public.visitors.first_landing_page IS NULL AND public.visitors.first_utm_source IS NULL
        THEN v_channel
      ELSE public.visitors.channel_group
    END,
    last_utm_source = COALESCE(NULLIF(left(btrim(COALESCE(p_last_utm_source, '')), 128), ''), public.visitors.last_utm_source),
    last_utm_medium = COALESCE(NULLIF(left(btrim(COALESCE(p_last_utm_medium, '')), 128), ''), public.visitors.last_utm_medium),
    last_utm_campaign = COALESCE(NULLIF(left(btrim(COALESCE(p_last_utm_campaign, '')), 128), ''), public.visitors.last_utm_campaign),
    trigger_content_slug = COALESCE(NULLIF(left(btrim(COALESCE(p_trigger_content_slug, '')), 128), ''), public.visitors.trigger_content_slug),
    device_type = COALESCE(v_device, public.visitors.device_type)
  RETURNING id INTO v_visitor_id;

  RETURN v_visitor_id;
END;
$$;

ALTER FUNCTION public.record_visitor_attribution(
  varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar
) OWNER TO "shd_attempt_mgr";
REVOKE ALL ON FUNCTION public.record_visitor_attribution(
  varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_visitor_attribution(
  varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar
) TO "shd_app";

--> statement-breakpoint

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
  v_first_utm_source varchar(128);
  v_first_utm_medium varchar(128);
  v_first_utm_campaign varchar(128);
  v_first_utm_content varchar(128);
  v_first_landing_page varchar(255);
  v_last_utm_source varchar(128);
  v_last_utm_medium varchar(128);
  v_last_utm_campaign varchar(128);
  v_trigger_slug varchar(128);
  v_attempt_exam_slug varchar(128);
  v_channel_group varchar(32);
  v_device_type varchar(16);
  v_data_origin varchar(24);
BEGIN
  SELECT
    v.id,
    v.first_utm_source,
    v.first_utm_medium,
    v.first_utm_campaign,
    v.first_utm_content,
    v.first_landing_page,
    v.last_utm_source,
    v.last_utm_medium,
    v.last_utm_campaign,
    v.trigger_content_slug,
    COALESCE(v.channel_group, 'direct'),
    v.device_type,
    COALESCE(v.data_origin, 'legacy_unclassified')
  INTO
    v_visitor_id,
    v_first_utm_source,
    v_first_utm_medium,
    v_first_utm_campaign,
    v_first_utm_content,
    v_first_landing_page,
    v_last_utm_source,
    v_last_utm_medium,
    v_last_utm_campaign,
    v_trigger_slug,
    v_channel_group,
    v_device_type,
    v_data_origin
  FROM public.visitors v
  WHERE v.visitor_token_hash = p_caller_token_hash;

  IF v_visitor_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Visitor does not exist' USING ERRCODE = '28000';
  END IF;

  SELECT e.slug
  INTO v_attempt_exam_slug
  FROM public.exam_attempts ea
  JOIN public.exam_versions ev ON ev.id = ea.version_id
  JOIN public.exams e ON e.id = ev.exam_id
  WHERE ea.id = p_attempt_id
    AND ea.visitor_id = v_visitor_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'FORBIDDEN: Attempt does not belong to visitor' USING ERRCODE = '42501';
  END IF;

  v_trigger_slug := COALESCE(NULLIF(btrim(COALESCE(v_trigger_slug, '')), ''), v_attempt_exam_slug);

  SELECT age_group INTO v_age_group
  FROM public.learners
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
  FROM public.learning_goals
  WHERE code = v_goal_code
  LIMIT 1;

  IF v_goal_id IS NULL THEN
    SELECT id INTO v_goal_id FROM public.learning_goals ORDER BY is_active DESC, code ASC LIMIT 1;
  END IF;

  SELECT id INTO v_persona_id
  FROM public.persona_types
  WHERE code = v_age_group
  LIMIT 1;

  IF v_persona_id IS NULL THEN
    SELECT id INTO v_persona_id FROM public.persona_types ORDER BY is_active DESC, code ASC LIMIT 1;
  END IF;

  SELECT GREATEST(COUNT(*)::integer, 1)
  INTO v_attempts_count
  FROM public.exam_attempts
  WHERE visitor_id = v_visitor_id OR learner_id = p_learner_id;

  INSERT INTO public.leads (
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
    tier_updated_at,
    first_utm_source,
    first_utm_medium,
    first_utm_campaign,
    first_utm_content,
    first_landing_page,
    last_utm_source,
    last_utm_medium,
    last_utm_campaign,
    trigger_content_slug,
    channel_group,
    device_type,
    data_origin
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
    clock_timestamp(),
    v_first_utm_source,
    v_first_utm_medium,
    v_first_utm_campaign,
    v_first_utm_content,
    v_first_landing_page,
    v_last_utm_source,
    v_last_utm_medium,
    v_last_utm_campaign,
    v_trigger_slug,
    v_channel_group,
    v_device_type,
    v_data_origin
  )
  ON CONFLICT (learner_id) DO UPDATE SET
    latest_attempt_id = EXCLUDED.latest_attempt_id,
    learning_goal_id = EXCLUDED.learning_goal_id,
    persona_type_id = EXCLUDED.persona_type_id,
    lead_temperature = CASE
      WHEN public.leads.lead_temperature = 'hot' OR EXCLUDED.lead_temperature = 'hot' THEN 'hot'
      ELSE EXCLUDED.lead_temperature
    END,
    lifecycle_tier = CASE
      WHEN public.leads.lifecycle_tier = 'hot' OR EXCLUDED.lifecycle_tier = 'hot' THEN 'hot'
      ELSE EXCLUDED.lifecycle_tier
    END,
    lifecycle_group = CASE
      WHEN EXCLUDED.lifecycle_group <> 'unclassified' THEN EXCLUDED.lifecycle_group
      ELSE public.leads.lifecycle_group
    END,
    expected_graduation_year = COALESCE(EXCLUDED.expected_graduation_year, public.leads.expected_graduation_year),
    has_relatives_in_germany = COALESCE(EXCLUDED.has_relatives_in_germany, public.leads.has_relatives_in_germany),
    total_attempts_count = GREATEST(public.leads.total_attempts_count, EXCLUDED.total_attempts_count),
    last_temperature_calculated_at = clock_timestamp(),
    tier_updated_at = clock_timestamp(),
    first_utm_source = CASE
      WHEN public.leads.first_landing_page IS NULL AND public.leads.first_utm_source IS NULL
        THEN EXCLUDED.first_utm_source
      ELSE public.leads.first_utm_source
    END,
    first_utm_medium = CASE
      WHEN public.leads.first_landing_page IS NULL AND public.leads.first_utm_source IS NULL
        THEN EXCLUDED.first_utm_medium
      ELSE public.leads.first_utm_medium
    END,
    first_utm_campaign = CASE
      WHEN public.leads.first_landing_page IS NULL AND public.leads.first_utm_source IS NULL
        THEN EXCLUDED.first_utm_campaign
      ELSE public.leads.first_utm_campaign
    END,
    first_utm_content = CASE
      WHEN public.leads.first_landing_page IS NULL AND public.leads.first_utm_source IS NULL
        THEN EXCLUDED.first_utm_content
      ELSE public.leads.first_utm_content
    END,
    first_landing_page = CASE
      WHEN public.leads.first_landing_page IS NULL AND public.leads.first_utm_source IS NULL
        THEN EXCLUDED.first_landing_page
      ELSE public.leads.first_landing_page
    END,
    channel_group = CASE
      WHEN public.leads.first_landing_page IS NULL AND public.leads.first_utm_source IS NULL
        THEN EXCLUDED.channel_group
      ELSE public.leads.channel_group
    END,
    last_utm_source = COALESCE(EXCLUDED.last_utm_source, public.leads.last_utm_source),
    last_utm_medium = COALESCE(EXCLUDED.last_utm_medium, public.leads.last_utm_medium),
    last_utm_campaign = COALESCE(EXCLUDED.last_utm_campaign, public.leads.last_utm_campaign),
    trigger_content_slug = COALESCE(EXCLUDED.trigger_content_slug, public.leads.trigger_content_slug),
    device_type = COALESCE(EXCLUDED.device_type, public.leads.device_type),
    data_origin = CASE
      WHEN EXCLUDED.data_origin IN ('production', 'demo', 'test') THEN EXCLUDED.data_origin
      ELSE public.leads.data_origin
    END
  RETURNING id INTO v_lead_id;

  RETURN v_lead_id;
END;
$$;

ALTER FUNCTION public.upsert_learner_lead(varchar, uuid, uuid, text, integer, integer, boolean) OWNER TO "shd_auth_admin";
REVOKE ALL ON FUNCTION public.upsert_learner_lead(varchar, uuid, uuid, text, integer, integer, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.upsert_learner_lead(varchar, uuid, uuid, text, integer, integer, boolean) TO "shd_app";

--> statement-breakpoint

CREATE OR REPLACE FUNCTION public.record_lead_attribution(
  p_caller_token_hash varchar(64),
  p_lead_id uuid,
  p_data_origin varchar(24) DEFAULT NULL,
  p_first_utm_source varchar(128) DEFAULT NULL,
  p_first_utm_medium varchar(128) DEFAULT NULL,
  p_first_utm_campaign varchar(128) DEFAULT NULL,
  p_first_utm_content varchar(128) DEFAULT NULL,
  p_first_landing_page varchar(255) DEFAULT NULL,
  p_last_utm_source varchar(128) DEFAULT NULL,
  p_last_utm_medium varchar(128) DEFAULT NULL,
  p_last_utm_campaign varchar(128) DEFAULT NULL,
  p_trigger_content_slug varchar(128) DEFAULT NULL,
  p_channel_group varchar(32) DEFAULT NULL,
  p_device_type varchar(16) DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_visitor_id uuid;
  v_origin varchar(24);
  v_channel varchar(32);
  v_device varchar(16);
BEGIN
  SELECT v.id INTO v_visitor_id
  FROM public.visitors v
  WHERE v.visitor_token_hash = p_caller_token_hash;

  IF v_visitor_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Visitor does not exist' USING ERRCODE = '28000';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.leads ld
    JOIN public.exam_attempts ea ON ea.learner_id = ld.learner_id
    WHERE ld.id = p_lead_id
      AND ea.visitor_id = v_visitor_id
  ) THEN
    RAISE EXCEPTION 'FORBIDDEN: Lead is not owned by visitor' USING ERRCODE = '42501';
  END IF;

  v_origin := CASE
    WHEN p_data_origin IN ('production', 'demo', 'test', 'legacy_unclassified') THEN p_data_origin
    ELSE NULL
  END;

  v_channel := CASE
    WHEN p_channel_group IN ('organic_seo', 'organic_geo', 'paid_ads', 'social_organic', 'referral', 'direct')
      THEN p_channel_group
    ELSE NULL
  END;

  v_device := CASE
    WHEN p_device_type IN ('mobile', 'desktop', 'tablet') THEN p_device_type
    ELSE NULL
  END;

  UPDATE public.leads ld
  SET
    data_origin = COALESCE(v_origin, ld.data_origin),
    first_utm_source = CASE
      WHEN ld.first_landing_page IS NULL AND ld.first_utm_source IS NULL
        THEN COALESCE(NULLIF(left(btrim(COALESCE(p_first_utm_source, '')), 128), ''), ld.first_utm_source)
      ELSE ld.first_utm_source
    END,
    first_utm_medium = CASE
      WHEN ld.first_landing_page IS NULL AND ld.first_utm_source IS NULL
        THEN COALESCE(NULLIF(left(btrim(COALESCE(p_first_utm_medium, '')), 128), ''), ld.first_utm_medium)
      ELSE ld.first_utm_medium
    END,
    first_utm_campaign = CASE
      WHEN ld.first_landing_page IS NULL AND ld.first_utm_source IS NULL
        THEN COALESCE(NULLIF(left(btrim(COALESCE(p_first_utm_campaign, '')), 128), ''), ld.first_utm_campaign)
      ELSE ld.first_utm_campaign
    END,
    first_utm_content = CASE
      WHEN ld.first_landing_page IS NULL AND ld.first_utm_source IS NULL
        THEN COALESCE(NULLIF(left(btrim(COALESCE(p_first_utm_content, '')), 128), ''), ld.first_utm_content)
      ELSE ld.first_utm_content
    END,
    first_landing_page = CASE
      WHEN ld.first_landing_page IS NULL AND ld.first_utm_source IS NULL
        THEN COALESCE(NULLIF(left(btrim(COALESCE(p_first_landing_page, '')), 255), ''), ld.first_landing_page)
      ELSE ld.first_landing_page
    END,
    channel_group = CASE
      WHEN ld.first_landing_page IS NULL AND ld.first_utm_source IS NULL
        THEN COALESCE(v_channel, ld.channel_group)
      ELSE ld.channel_group
    END,
    last_utm_source = COALESCE(NULLIF(left(btrim(COALESCE(p_last_utm_source, '')), 128), ''), ld.last_utm_source),
    last_utm_medium = COALESCE(NULLIF(left(btrim(COALESCE(p_last_utm_medium, '')), 128), ''), ld.last_utm_medium),
    last_utm_campaign = COALESCE(NULLIF(left(btrim(COALESCE(p_last_utm_campaign, '')), 128), ''), ld.last_utm_campaign),
    trigger_content_slug = COALESCE(NULLIF(left(btrim(COALESCE(p_trigger_content_slug, '')), 128), ''), ld.trigger_content_slug),
    device_type = COALESCE(v_device, ld.device_type)
  WHERE ld.id = p_lead_id;

  RETURN p_lead_id;
END;
$$;

ALTER FUNCTION public.record_lead_attribution(
  varchar, uuid, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar
) OWNER TO "shd_auth_admin";
REVOKE ALL ON FUNCTION public.record_lead_attribution(
  varchar, uuid, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_lead_attribution(
  varchar, uuid, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar, varchar
) TO "shd_app";

--> statement-breakpoint

CREATE OR REPLACE FUNCTION public.upsert_marketing_cost_entry(
  p_id uuid DEFAULT NULL,
  p_period_month varchar(7) DEFAULT NULL,
  p_data_origin varchar(24) DEFAULT 'production',
  p_cost_category varchar(32) DEFAULT 'media_ads',
  p_channel_group varchar(32) DEFAULT 'paid_ads',
  p_utm_campaign varchar(128) DEFAULT NULL,
  p_utm_source varchar(128) DEFAULT NULL,
  p_title varchar(180) DEFAULT NULL,
  p_amount_vnd bigint DEFAULT 0,
  p_notes text DEFAULT NULL,
  p_actor_email varchar(160) DEFAULT 'admin@shd.edu.vn'
) RETURNS TABLE (
  id uuid,
  period_month varchar(7),
  period_start date,
  period_end date,
  data_origin varchar(24),
  cost_category varchar(32),
  channel_group varchar(32),
  utm_campaign varchar(128),
  utm_source varchar(128),
  title varchar(180),
  amount_vnd bigint,
  notes text,
  created_by varchar(160),
  updated_by varchar(160),
  created_at timestamptz,
  updated_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_month varchar(7);
  v_start date;
  v_end date;
  v_title varchar(180);
  v_actor varchar(160);
  v_target_id uuid;
BEGIN
  v_month := btrim(COALESCE(p_period_month, ''));
  IF v_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' THEN
    RAISE EXCEPTION 'INVALID_ARGUMENT: period_month must be YYYY-MM' USING ERRCODE = '22000';
  END IF;

  IF p_data_origin NOT IN ('production', 'demo', 'test', 'legacy_unclassified') THEN
    RAISE EXCEPTION 'INVALID_ARGUMENT: Invalid data_origin' USING ERRCODE = '22000';
  END IF;

  IF p_cost_category NOT IN ('media_ads', 'content_seo', 'infra_ops', 'staff_ops', 'other_fixed') THEN
    RAISE EXCEPTION 'INVALID_ARGUMENT: Invalid cost_category' USING ERRCODE = '22000';
  END IF;

  IF p_channel_group NOT IN ('organic_seo', 'organic_geo', 'paid_ads', 'social_organic', 'referral', 'direct', 'all_channels') THEN
    RAISE EXCEPTION 'INVALID_ARGUMENT: Invalid channel_group' USING ERRCODE = '22000';
  END IF;

  v_title := NULLIF(left(btrim(COALESCE(p_title, '')), 180), '');
  IF v_title IS NULL THEN
    RAISE EXCEPTION 'INVALID_ARGUMENT: title is required' USING ERRCODE = '22000';
  END IF;

  IF p_amount_vnd IS NULL OR p_amount_vnd < 0 THEN
    RAISE EXCEPTION 'INVALID_ARGUMENT: amount_vnd must be >= 0' USING ERRCODE = '22000';
  END IF;

  v_start := to_date(v_month || '-01', 'YYYY-MM-DD');
  v_end := (v_start + interval '1 month - 1 day')::date;
  v_actor := COALESCE(NULLIF(left(btrim(COALESCE(p_actor_email, '')), 160), ''), 'admin@shd.edu.vn');

  IF p_id IS NULL THEN
    INSERT INTO public.marketing_cost_ledger (
      period_month,
      period_start,
      period_end,
      data_origin,
      cost_category,
      channel_group,
      utm_campaign,
      utm_source,
      title,
      amount_vnd,
      notes,
      created_by,
      updated_by
    ) VALUES (
      v_month,
      v_start,
      v_end,
      p_data_origin,
      p_cost_category,
      p_channel_group,
      NULLIF(left(btrim(COALESCE(p_utm_campaign, '')), 128), ''),
      NULLIF(left(btrim(COALESCE(p_utm_source, '')), 128), ''),
      v_title,
      p_amount_vnd,
      NULLIF(btrim(COALESCE(p_notes, '')), ''),
      v_actor,
      v_actor
    )
    RETURNING public.marketing_cost_ledger.id INTO v_target_id;
  ELSE
    UPDATE public.marketing_cost_ledger mcl
    SET
      period_month = v_month,
      period_start = v_start,
      period_end = v_end,
      data_origin = p_data_origin,
      cost_category = p_cost_category,
      channel_group = p_channel_group,
      utm_campaign = NULLIF(left(btrim(COALESCE(p_utm_campaign, '')), 128), ''),
      utm_source = NULLIF(left(btrim(COALESCE(p_utm_source, '')), 128), ''),
      title = v_title,
      amount_vnd = p_amount_vnd,
      notes = NULLIF(btrim(COALESCE(p_notes, '')), ''),
      updated_by = v_actor,
      updated_at = clock_timestamp()
    WHERE mcl.id = p_id
    RETURNING mcl.id INTO v_target_id;

    IF v_target_id IS NULL THEN
      RAISE EXCEPTION 'NOT_FOUND: Marketing cost entry does not exist' USING ERRCODE = 'P0002';
    END IF;
  END IF;

  RETURN QUERY
  SELECT
    mcl.id,
    mcl.period_month,
    mcl.period_start,
    mcl.period_end,
    mcl.data_origin,
    mcl.cost_category,
    mcl.channel_group,
    mcl.utm_campaign,
    mcl.utm_source,
    mcl.title,
    mcl.amount_vnd,
    mcl.notes,
    mcl.created_by,
    mcl.updated_by,
    mcl.created_at,
    mcl.updated_at
  FROM public.marketing_cost_ledger mcl
  WHERE mcl.id = v_target_id;
END;
$$;

ALTER FUNCTION public.upsert_marketing_cost_entry(
  uuid, varchar, varchar, varchar, varchar, varchar, varchar, varchar, bigint, text, varchar
) OWNER TO "shd_ledger_admin";
REVOKE ALL ON FUNCTION public.upsert_marketing_cost_entry(
  uuid, varchar, varchar, varchar, varchar, varchar, varchar, varchar, bigint, text, varchar
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.upsert_marketing_cost_entry(
  uuid, varchar, varchar, varchar, varchar, varchar, varchar, varchar, bigint, text, varchar
) TO "shd_staff_api";

--> statement-breakpoint

CREATE OR REPLACE FUNCTION public.delete_marketing_cost_entry(
  p_id uuid
) RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_deleted uuid;
BEGIN
  DELETE FROM public.marketing_cost_ledger
  WHERE id = p_id
  RETURNING id INTO v_deleted;

  IF v_deleted IS NULL THEN
    RAISE EXCEPTION 'NOT_FOUND: Marketing cost entry does not exist' USING ERRCODE = 'P0002';
  END IF;

  RETURN true;
END;
$$;

ALTER FUNCTION public.delete_marketing_cost_entry(uuid) OWNER TO "shd_ledger_admin";
REVOKE ALL ON FUNCTION public.delete_marketing_cost_entry(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_marketing_cost_entry(uuid) TO "shd_staff_api";
