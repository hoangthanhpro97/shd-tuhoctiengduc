-- Migration: 0044_p2_db_security_views.sql
-- P2-DB-VIEWS: Tạo 6 Security Barrier Views chỉ đọc cho shd_staff_api dưới quyền chủ sở hữu
-- tách biệt ít đặc quyền nhất (shd_analytics_owner), thu hồi SELECT trực tiếp trên 6 bảng nguồn nhạy cảm.
-- Nguyên tắc: Additive-only + Privacy-by-Design, tuyệt đối không dùng SELECT *, bảo toàn INV-34 & INV-40.

-- 1. Tạo role NOLOGIN chuyên biệt sở hữu Views phân tích (shd_analytics_owner)
--    Không có SUPERUSER, BYPASSRLS, CREATEROLE, CREATEDB và ZERO quyền INSERT/UPDATE/DELETE/TRUNCATE.
DO $$
DECLARE
  v_current_user text := current_user;
  v_can_create boolean := false;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'shd_analytics_owner') THEN
    SELECT (rolsuper OR rolcreaterole) INTO v_can_create
    FROM pg_roles
    WHERE rolname = v_current_user;

    IF NOT COALESCE(v_can_create, false) THEN
      RAISE EXCEPTION 'Role [shd_analytics_owner] chưa tồn tại và [%] không có quyền CREATEROLE. Hãy chạy scripts/bootstrap-roles.mjs trước.', v_current_user;
    END IF;

    CREATE ROLE "shd_analytics_owner" NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;

  IF v_current_user <> 'shd_analytics_owner'
     AND NOT pg_has_role(v_current_user, 'shd_analytics_owner', 'MEMBER') THEN
    EXECUTE format('GRANT "shd_analytics_owner" TO %I WITH INHERIT TRUE', v_current_user);
  END IF;
END $$;

--> statement-breakpoint

-- 2. Cấp quyền SELECT tối thiểu theo từng cột cho riêng chủ sở hữu view (shd_analytics_owner)
--    Không cấp INSERT/UPDATE/DELETE/TRUNCATE; không cấp cột hash/IP/details/password_hash/email/full_name.
GRANT USAGE ON SCHEMA public TO "shd_analytics_owner";

GRANT SELECT (id, first_seen_at, last_active_at) ON TABLE "visitors" TO "shd_analytics_owner";
GRANT SELECT (id, attempt_id, visitor_id, event_name, event_payload, created_at) ON TABLE "learning_events" TO "shd_analytics_owner";
GRANT SELECT (id, attempt_id, stimulus_id, play_count, expires_at) ON TABLE "attempt_audio_plays" TO "shd_analytics_owner";
GRANT SELECT (id, attempt_id, full_solution_unlocked, unlocked_at) ON TABLE "attempt_entitlements" TO "shd_analytics_owner";
GRANT SELECT (id, version_id) ON TABLE "exam_attempts" TO "shd_analytics_owner";
GRANT SELECT (id, exam_id) ON TABLE "exam_versions" TO "shd_analytics_owner";
GRANT SELECT (id, staff_user_id, action, target_entity, target_entity_id, created_at) ON TABLE "audit_logs" TO "shd_analytics_owner";
GRANT SELECT (id, role) ON TABLE "staff_users" TO "shd_analytics_owner";
GRANT SELECT (id, external_event_id, event_type, processed, received_at, payload) ON TABLE "crm_inbound_events" TO "shd_analytics_owner";

--> statement-breakpoint

-- 3. Chỉ thu hồi quyền dư thừa không cần thiết trên 6 bảng nguồn nhạy cảm:
--    - Chặn 100% quyền SELECT/ghi trực tiếp khỏi PUBLIC, shd_staff_api và shd_readonly (phải đi qua 6 Security Views).
--    - Chặn quyền đọc/ghi của shd_app trên các bảng không thuộc Web học viên (audit_logs, crm_inbound_events, đọc learning_events),
--      ĐỒNG THỜI BẢO TOÀN quyền nghiệp vụ hợp lệ từ 0002:
--        * shd_app: INSERT ON learning_events (telemetry học tập), SELECT ON visitors/attempt_audio_plays/attempt_entitlements (Web runtime)
--        * shd_worker: SELECT, INSERT, UPDATE ON crm_inbound_events (webhook ingestion worker)
REVOKE ALL ON TABLE
  "visitors",
  "learning_events",
  "attempt_audio_plays",
  "attempt_entitlements",
  "audit_logs",
  "crm_inbound_events"
FROM PUBLIC, "shd_staff_api", "shd_readonly";

REVOKE ALL ON TABLE
  "audit_logs",
  "crm_inbound_events"
FROM "shd_app";

REVOKE SELECT, UPDATE, DELETE, TRUNCATE ON TABLE "learning_events" FROM "shd_app";
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE "visitors", "attempt_audio_plays", "attempt_entitlements" FROM "shd_app";

REVOKE ALL ON TABLE
  "visitors",
  "learning_events",
  "attempt_audio_plays",
  "attempt_entitlements",
  "audit_logs"
FROM "shd_worker";

REVOKE DELETE, TRUNCATE ON TABLE "crm_inbound_events" FROM "shd_worker";

--> statement-breakpoint

-- 4. View 1: v_staff_visitor_analytics (từ visitors — cắt bỏ visitor_token_hash, user_agent, ip_hash)
CREATE OR REPLACE VIEW "v_staff_visitor_analytics" WITH (security_barrier = true) AS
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

--> statement-breakpoint

-- 5. View 2: v_staff_learning_event_analytics (từ learning_events — allowlist key an toàn, cắt raw event_payload)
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
  END AS duration_sec
FROM learning_events le;

ALTER VIEW "v_staff_learning_event_analytics" OWNER TO "shd_analytics_owner";
REVOKE ALL ON TABLE "v_staff_learning_event_analytics" FROM PUBLIC, "shd_app", "shd_worker";
GRANT SELECT ON TABLE "v_staff_learning_event_analytics" TO "shd_staff_api", "shd_readonly";

--> statement-breakpoint

-- 6. View 3: v_staff_audio_usage_summary (từ attempt_audio_plays — cắt bỏ current_session_token_hash)
CREATE OR REPLACE VIEW "v_staff_audio_usage_summary" WITH (security_barrier = true) AS
SELECT
  aap.id,
  aap.attempt_id,
  aap.stimulus_id,
  aap.play_count,
  aap.expires_at
FROM attempt_audio_plays aap;

ALTER VIEW "v_staff_audio_usage_summary" OWNER TO "shd_analytics_owner";
REVOKE ALL ON TABLE "v_staff_audio_usage_summary" FROM PUBLIC, "shd_app", "shd_worker";
GRANT SELECT ON TABLE "v_staff_audio_usage_summary" TO "shd_staff_api", "shd_readonly";

--> statement-breakpoint

-- 7. View 4: v_staff_entitlement_summary (từ attempt_entitlements — gắn exam_id an toàn, zero PII)
CREATE OR REPLACE VIEW "v_staff_entitlement_summary" WITH (security_barrier = true) AS
SELECT
  ae.id,
  ae.attempt_id,
  ev.exam_id,
  ae.full_solution_unlocked,
  ae.unlocked_at
FROM attempt_entitlements ae
JOIN exam_attempts ea ON ea.id = ae.attempt_id
JOIN exam_versions ev ON ev.id = ea.version_id;

ALTER VIEW "v_staff_entitlement_summary" OWNER TO "shd_analytics_owner";
REVOKE ALL ON TABLE "v_staff_entitlement_summary" FROM PUBLIC, "shd_app", "shd_worker";
GRANT SELECT ON TABLE "v_staff_entitlement_summary" TO "shd_staff_api", "shd_readonly";

--> statement-breakpoint

-- 8. View 5: v_staff_audit_summary (từ audit_logs — cắt bỏ ip_hash, details tự do và PII nhân sự)
CREATE OR REPLACE VIEW "v_staff_audit_summary" WITH (security_barrier = true) AS
SELECT
  al.id,
  al.staff_user_id,
  COALESCE(su.role, 'system') AS staff_role_bucket,
  al.action,
  al.target_entity,
  al.target_entity_id,
  al.created_at
FROM audit_logs al
LEFT JOIN staff_users su ON su.id = al.staff_user_id;

ALTER VIEW "v_staff_audit_summary" OWNER TO "shd_analytics_owner";
REVOKE ALL ON TABLE "v_staff_audit_summary" FROM PUBLIC, "shd_app", "shd_worker";
GRANT SELECT ON TABLE "v_staff_audit_summary" TO "shd_staff_api", "shd_readonly";

--> statement-breakpoint

-- 9. View 6: v_staff_crm_event_summary (từ crm_inbound_events — cắt bỏ raw payload JSONB webhook đối tác)
CREATE OR REPLACE VIEW "v_staff_crm_event_summary" WITH (security_barrier = true) AS
SELECT
  cie.id,
  cie.external_event_id,
  cie.event_type,
  cie.processed,
  cie.received_at,
  NULLIF(left(COALESCE(cie.payload->>'status', ''), 32), '') AS payload_status
FROM crm_inbound_events cie;

ALTER VIEW "v_staff_crm_event_summary" OWNER TO "shd_analytics_owner";
REVOKE ALL ON TABLE "v_staff_crm_event_summary" FROM PUBLIC, "shd_app", "shd_worker";
GRANT SELECT ON TABLE "v_staff_crm_event_summary" TO "shd_staff_api", "shd_readonly";
