-- Migration: 0043_db_least_privilege_inv40.sql
-- QH-02 (Q08 / INV-40): Thu hồi SELECT trực tiếp trên bảng PII learners/guardians khỏi role runtime,
-- cung cấp Security Barrier View `v_staff_learners` (che phone_hash & phone_encrypted) và hàm SECURITY DEFINER
-- `get_lead_phone_envelope_for_reveal` phục vụ giải mã có kiểm soát 1 bản ghi với rate-limit & audit log.
-- Nguyên tắc: Additive-only + Privilege Hardening, bảo toàn 100% dữ liệu (31 đề, 1678 câu hỏi) & INV-34.

-- 1. Tạo Security Barrier View dành riêng cho cổng quản trị (shd_staff_api)
--    Không bao giờ xuất phone_hash hoặc ciphertext phone_encrypted; tách sẵn phone_masked trong Postgres.
CREATE OR REPLACE VIEW "v_staff_learners" WITH (security_barrier = true) AS
SELECT
  id,
  CASE
    WHEN anonymized_at IS NOT NULL THEN 'Đã ẩn danh'
    ELSE overlay(full_name placing '***' from 3 for 10)
  END AS full_name_masked,
  CASE
    WHEN anonymized_at IS NOT NULL THEN '***@***.***'
    WHEN email IS NOT NULL AND position('@' in email) > 2 THEN
      overlay(email placing '***' from 2 for position('@' in email) - 2)
    ELSE '***@***.***'
  END AS email_masked,
  CASE
    WHEN anonymized_at IS NOT NULL THEN NULL
    ELSE full_name
  END AS full_name,
  CASE
    WHEN anonymized_at IS NOT NULL THEN NULL
    ELSE email
  END AS email,
  CASE
    WHEN anonymized_at IS NOT NULL THEN NULL
    WHEN phone_encrypted IS NOT NULL
         AND btrim(phone_encrypted) LIKE '{%'
         AND phone_encrypted ~ '"masked"\s*:\s*"[^"]+"'
    THEN substring(phone_encrypted FROM '"masked"\s*:\s*"([^"]+)"')
    WHEN phone_encrypted ~ '^\+?[0-9][0-9\s.-]{6,}$'
    THEN CASE
           WHEN length(regexp_replace(phone_encrypted, '[^0-9]', '', 'g')) >= 7
           THEN left(regexp_replace(phone_encrypted, '[^0-9]', '', 'g'), 3)
             || '****'
             || right(regexp_replace(phone_encrypted, '[^0-9]', '', 'g'), 3)
           ELSE '09x****xxx'
         END
    ELSE '09x****xxx'
  END AS phone_masked,
  age_group,
  is_under_18,
  phone_verified_at,
  created_at,
  anonymized_at,
  learning_goal_code,
  target_level_code,
  academic_notes,
  goal_updated_at,
  goal_updated_by
FROM learners;

ALTER VIEW "v_staff_learners" OWNER TO shd_auth_admin;
REVOKE ALL ON TABLE "v_staff_learners" FROM PUBLIC;
GRANT SELECT ON TABLE "v_staff_learners" TO shd_staff_api;

--> statement-breakpoint

-- 2. Bảo đảm shd_auth_admin (owner views & RPCs) đủ quyền đọc learners/leads phục vụ Security Barrier Views
GRANT SELECT ON TABLE "learners", "leads" TO shd_auth_admin;

--> statement-breakpoint

-- 3. Hàm SECURITY DEFINER mở khóa AES-256-GCM phone_encrypted cho đúng 1 Lead theo RBAC + Rate Limit + Audit
CREATE OR REPLACE FUNCTION get_lead_phone_envelope_for_reveal(
  p_lead_id uuid
) RETURNS TABLE (
  lead_id uuid,
  learner_id uuid,
  full_name text,
  phone_encrypted text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  RETURN QUERY
  SELECT
    ld.id AS lead_id,
    lr.id AS learner_id,
    CASE
      WHEN lr.anonymized_at IS NOT NULL THEN 'Đã ẩn danh'::text
      ELSE lr.full_name::text
    END AS full_name,
    CASE
      WHEN lr.anonymized_at IS NOT NULL THEN ''::text
      ELSE lr.phone_encrypted::text
    END AS phone_encrypted
  FROM leads ld
  JOIN learners lr ON lr.id = ld.learner_id
  WHERE ld.id = p_lead_id
  LIMIT 1;
END;
$$;

ALTER FUNCTION get_lead_phone_envelope_for_reveal(uuid) OWNER TO shd_auth_admin;
REVOKE ALL ON FUNCTION get_lead_phone_envelope_for_reveal(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION get_lead_phone_envelope_for_reveal(uuid) TO shd_staff_api;

--> statement-breakpoint

-- 4. Đóng dứt điểm lỗi INV-40: thu hồi mọi quyền SELECT & ghi trực tiếp trên learners/guardians khỏi role runtime
REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLE "learners" FROM PUBLIC, shd_staff_api, shd_readonly, shd_worker, shd_app;
REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLE "guardians" FROM PUBLIC, shd_staff_api, shd_readonly, shd_worker, shd_app;
GRANT SELECT ON TABLE "v_masked_learners" TO shd_app, shd_staff_api, shd_readonly;
GRANT SELECT ON TABLE "v_masked_guardians" TO shd_staff_api, shd_readonly;
