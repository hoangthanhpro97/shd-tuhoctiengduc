-- Migration: 0034_real_phone_envelope_encryption.sql
-- Lưu ciphertext AES-256-GCM thật vào learners.phone_encrypted qua create_learner
-- đồng thời tương thích ngược các lời gọi cũ và dữ liệu placeholder trước migration 0034.

DROP FUNCTION IF EXISTS create_learner(varchar, varchar, varchar, varchar, varchar);

CREATE OR REPLACE FUNCTION create_learner(
  p_caller_token_hash varchar(64),
  p_full_name varchar(128),
  p_phone_raw varchar(32),
  p_email varchar(255),
  p_age_group varchar(32),
  p_phone_encrypted text DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_visitor_id uuid;
  v_phone_hash varchar(64);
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

  v_phone_hash := encode(digest(p_phone_raw, 'sha256'), 'hex');
  v_is_under_18 := (p_age_group = 'student_under18');
  v_ciphertext := NULLIF(btrim(COALESCE(p_phone_encrypted, '')), '');

  SELECT id INTO v_learner_id
  FROM learners
  WHERE phone_hash = v_phone_hash;

  IF FOUND THEN
    IF v_ciphertext IS NOT NULL THEN
      UPDATE learners
      SET full_name = COALESCE(NULLIF(btrim(p_full_name), ''), full_name),
          email = COALESCE(NULLIF(btrim(COALESCE(p_email, '')), ''), email),
          age_group = p_age_group,
          is_under_18 = v_is_under_18,
          phone_encrypted = v_ciphertext
      WHERE id = v_learner_id;
    END IF;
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
    v_phone_hash,
    COALESCE(v_ciphertext, '{"ct": "encrypted_envelope_payload"}'),
    p_email,
    p_age_group,
    v_is_under_18,
    NULL
  ) RETURNING id INTO v_learner_id;

  RETURN v_learner_id;
END;
$$;

ALTER FUNCTION create_learner(varchar, varchar, varchar, varchar, varchar, text) OWNER TO shd_auth_admin;
REVOKE ALL ON FUNCTION create_learner(varchar, varchar, varchar, varchar, varchar, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION create_learner(varchar, varchar, varchar, varchar, varchar, text) TO shd_app;
