-- Migration: 0035_staff_auth_sessions_and_pii_hmac.sql
-- Mở rộng additive-only cho Auth Nhân sự thật (staff_users, staff_sessions),
-- mở rộng audit log cho M13 RBAC và hỗ trợ keyed HMAC phone_hash cho SEC-03.

-- 1. Bổ sung cột xác thực & thu hồi phiên trên staff_users (additive, giữ nguyên dữ liệu)
ALTER TABLE "staff_users"
  ADD COLUMN IF NOT EXISTS "password_hash" text,
  ADD COLUMN IF NOT EXISTS "token_version" integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "last_login_at" timestamptz,
  ADD COLUMN IF NOT EXISTS "updated_at" timestamptz NOT NULL DEFAULT now();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_staff_users_token_version'
  ) THEN
    ALTER TABLE "staff_users"
      ADD CONSTRAINT "chk_staff_users_token_version"
      CHECK ("token_version" >= 1);
  END IF;
END;
$$;

--> statement-breakpoint

-- 2. Bảng staff_sessions theo dõi & thu hồi phiên đăng nhập theo từng phiên/nhân sự
CREATE TABLE IF NOT EXISTS "staff_sessions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "staff_user_id" uuid NOT NULL REFERENCES "staff_users"("id") ON DELETE CASCADE,
  "token_version" integer NOT NULL,
  "user_agent" text,
  "ip_hash" varchar(64),
  "expires_at" timestamptz NOT NULL,
  "revoked_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "idx_staff_sessions_user_active"
  ON "staff_sessions" ("staff_user_id", "revoked_at", "expires_at" DESC);

ALTER TABLE "staff_sessions" OWNER TO shd_auth_admin;
REVOKE ALL ON TABLE "staff_users", "staff_sessions" FROM PUBLIC;

GRANT SELECT, INSERT, UPDATE ON TABLE "staff_users" TO shd_staff_api;
GRANT SELECT, INSERT, UPDATE ON TABLE "staff_sessions" TO shd_staff_api;
GRANT SELECT (id, email, full_name, role, is_active, token_version, last_login_at, created_at, updated_at)
  ON TABLE "staff_users" TO shd_readonly;
GRANT SELECT (id, staff_user_id, token_version, expires_at, revoked_at, created_at)
  ON TABLE "staff_sessions" TO shd_readonly;

--> statement-breakpoint

-- 3. Mở rộng ràng buộc actor_role & action của admin_audit_logs cho 5 vai trò chuẩn + thao tác nhân sự
ALTER TABLE "admin_audit_logs"
  DROP CONSTRAINT IF EXISTS "chk_admin_audit_logs_role";

ALTER TABLE "admin_audit_logs"
  ADD CONSTRAINT "chk_admin_audit_logs_role"
  CHECK (
    "actor_role" IN (
      'admin',
      'teacher',
      'advisor',
      'dpo',
      'auditor',
      'super_admin',
      'consultant',
      'system'
    )
  );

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
      'CREATE_EXAM_DRAFT',
      'UPDATE_EXAM_DRAFT',
      'DELETE_EXAM_DRAFT',
      'AI_CHECK_EXAM_DRAFT',
      'APPROVE_EXAM_DRAFT',
      'PUBLISH_EXAM_DRAFT',
      'CREATE_GIFT_CODE',
      'UPDATE_GIFT_CODE'
    )
  );

--> statement-breakpoint

-- 4. Hỗ trợ keyed HMAC phone_hash (p_phone_hash tùy chọn) cho create_learner & issue_otp (SEC-03)
-- Vẫn tương thích với dữ liệu SHA-256 trước 0035 và bảo toàn các hồ sơ hiện có.
DROP FUNCTION IF EXISTS create_learner(varchar, varchar, varchar, varchar, varchar, text);

CREATE OR REPLACE FUNCTION create_learner(
  p_caller_token_hash varchar(64),
  p_full_name varchar(128),
  p_phone_raw varchar(32),
  p_email varchar(255),
  p_age_group varchar(32),
  p_phone_encrypted text DEFAULT NULL,
  p_phone_hash varchar(64) DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_visitor_id uuid;
  v_hmac_hash varchar(64);
  v_legacy_hash varchar(64);
  v_target_hash varchar(64);
  v_learner_id uuid;
  v_is_under_18 boolean;
  v_ciphertext text;
BEGIN
  SELECT id INTO v_visitor_id
  FROM visitors
  WHERE visitor_token_hash = p_caller_token_hash;

  IF v_visitor_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Visitor không tồn tại' USING ERRCODE = '28000';
  END IF;

  v_hmac_hash := NULLIF(btrim(COALESCE(p_phone_hash, '')), '');
  v_legacy_hash := encode(digest(p_phone_raw, 'sha256'), 'hex');
  v_target_hash := COALESCE(v_hmac_hash, v_legacy_hash);
  v_is_under_18 := (p_age_group = 'student_under18');
  v_ciphertext := NULLIF(btrim(COALESCE(p_phone_encrypted, '')), '');

  SELECT id INTO v_learner_id
  FROM learners
  WHERE phone_hash = v_target_hash;

  IF NOT FOUND AND v_hmac_hash IS NOT NULL THEN
    SELECT id INTO v_learner_id
    FROM learners
    WHERE phone_hash = v_legacy_hash;
  END IF;

  IF v_learner_id IS NOT NULL THEN
    UPDATE learners
    SET full_name = COALESCE(NULLIF(btrim(p_full_name), ''), full_name),
        email = COALESCE(NULLIF(btrim(COALESCE(p_email, '')), ''), email),
        age_group = p_age_group,
        is_under_18 = v_is_under_18,
        phone_hash = v_target_hash,
        phone_encrypted = COALESCE(v_ciphertext, phone_encrypted)
    WHERE id = v_learner_id;
    RETURN v_learner_id;
  END IF;

  INSERT INTO learners (
    full_name,
    phone_hash,
    phone_encrypted,
    email,
    age_group,
    is_under_18,
    phone_verified_at
  ) VALUES (
    p_full_name,
    v_target_hash,
    COALESCE(v_ciphertext, '{"ct": "encrypted_envelope_payload"}'),
    p_email,
    p_age_group,
    v_is_under_18,
    NULL
  ) RETURNING id INTO v_learner_id;

  RETURN v_learner_id;
END;
$$;

ALTER FUNCTION create_learner(varchar, varchar, varchar, varchar, varchar, text, varchar) OWNER TO shd_auth_admin;
REVOKE ALL ON FUNCTION create_learner(varchar, varchar, varchar, varchar, varchar, text, varchar) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION create_learner(varchar, varchar, varchar, varchar, varchar, text, varchar) TO shd_app;

--> statement-breakpoint

DROP FUNCTION IF EXISTS issue_otp(varchar, uuid, varchar, varchar);

CREATE OR REPLACE FUNCTION issue_otp(
  p_caller_token_hash varchar(64),
  p_attempt_id uuid,
  p_phone_raw varchar(32),
  p_channel varchar(16),
  p_phone_hash varchar(64) DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_visitor_id uuid;
  v_phone_hash varchar(64);
  v_otp_code varchar(6);
  v_otp_hash varchar(64);
  v_challenge_id uuid;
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
    RAISE EXCEPTION 'FORBIDDEN: OTP attempt does not belong to visitor' USING ERRCODE = '42501';
  END IF;

  IF p_channel NOT IN ('sms', 'zalo_zns') THEN
    RAISE EXCEPTION 'INVALID_ARGUMENT: Unsupported OTP channel' USING ERRCODE = '22000';
  END IF;

  v_phone_hash := COALESCE(
    NULLIF(btrim(COALESCE(p_phone_hash, '')), ''),
    encode(digest(p_phone_raw, 'sha256'), 'hex')
  );
  v_otp_code := lpad((floor(random() * 900000) + 100000)::text, 6, '0');
  v_otp_hash := encode(digest(v_otp_code, 'sha256'), 'hex');

  INSERT INTO otp_challenges (
    attempt_id,
    visitor_id,
    phone_hash,
    otp_hash,
    channel,
    attempts_count,
    status,
    expires_at
  )
  VALUES (
    p_attempt_id,
    v_visitor_id,
    v_phone_hash,
    v_otp_hash,
    p_channel,
    0,
    'pending',
    clock_timestamp() + interval '5 minutes'
  )
  RETURNING id INTO v_challenge_id;

  RETURN jsonb_build_object('challenge_id', v_challenge_id, 'otp_code', v_otp_code);
END;
$$;

ALTER FUNCTION issue_otp(varchar, uuid, varchar, varchar, varchar) OWNER TO shd_auth_admin;
REVOKE ALL ON FUNCTION issue_otp(varchar, uuid, varchar, varchar, varchar) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION issue_otp(varchar, uuid, varchar, varchar, varchar) TO shd_app;
