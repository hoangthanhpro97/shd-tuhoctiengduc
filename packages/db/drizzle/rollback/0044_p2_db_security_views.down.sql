-- Rollback script for Migration 0044_p2_db_security_views.sql
-- An toàn, idempotent: gỡ 6 Security Barrier Views P2 và thu hồi quyền SELECT cột đã cấp cho shd_analytics_owner.
-- Không xóa dữ liệu, không ảnh hưởng các bảng gốc hay Migration 0000-0043.

DROP VIEW IF EXISTS "v_staff_crm_event_summary";
DROP VIEW IF EXISTS "v_staff_audit_summary";
DROP VIEW IF EXISTS "v_staff_entitlement_summary";
DROP VIEW IF EXISTS "v_staff_audio_usage_summary";
DROP VIEW IF EXISTS "v_staff_learning_event_analytics";
DROP VIEW IF EXISTS "v_staff_visitor_analytics";

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'shd_analytics_owner') THEN
    REVOKE ALL ON TABLE
      "visitors",
      "learning_events",
      "attempt_audio_plays",
      "attempt_entitlements",
      "exam_attempts",
      "exam_versions",
      "audit_logs",
      "staff_users",
      "crm_inbound_events"
    FROM "shd_analytics_owner";
  END IF;
END $$;

-- Khôi phục quyền SELECT của shd_readonly theo baseline 0002 / 0043
GRANT SELECT ON TABLE
  "visitors",
  "learning_events",
  "attempt_audio_plays",
  "attempt_entitlements",
  "audit_logs",
  "crm_inbound_events"
TO "shd_readonly";

-- Để chuẩn bị re-apply Migration 0044 qua scripts/migrate.mjs trong môi trường kiểm thử:
DELETE FROM "__shd_migrations" WHERE "name" = '0044_p2_db_security_views.sql';
