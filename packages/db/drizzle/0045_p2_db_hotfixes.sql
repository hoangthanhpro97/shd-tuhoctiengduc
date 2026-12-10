-- Migration: 0045_p2_db_hotfixes.sql
-- P2-DB-HOTFIX (Final DB Infra Round):
--   1. Hotfix 01: RPC SECURITY DEFINER `check_learner_career_consent_eligibility` + gia cố `record_consent`
--      cho shd_app (loại bỏ truy vấn trực tiếp learners/guardians trong apps/web/lib/server/lead-gate-service.ts).
--   2. Hotfix 02: Cập nhật nguyên tử hàm `start_audio_play()` sửa lỗi NULL + 1 ở lượt nghe đầu & chống race concurrency.
--   3. Thu hồi quyền dư thừa `CREATE ON SCHEMA public` khỏi `shd_analytics_owner` sau khi hoàn tất sở hữu Views (0044).
-- Nguyên tắc: Additive-only + Privacy-by-Design; tuyệt đối không sửa 0000-0044, bảo toàn INV-34 & INV-40.

-- ============================================================================
-- 1. HOTFIX 01: Career Consent Eligibility RPC & Hardened `record_consent`
-- ============================================================================

CREATE OR REPLACE FUNCTION public.check_learner_career_consent_eligibility(
  p_caller_token_hash varchar(64),
  p_learner_id uuid,
  p_attempt_id uuid DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_visitor_id uuid;
  v_is_under_18 boolean;
  v_approved_guardian_id uuid;
  v_latest_career_action varchar(16);
  v_consent_revoked boolean := false;
  v_marketing_opted_out boolean := false;
  v_guardian_ok boolean := false;
  v_eligible boolean := false;
BEGIN
  SELECT v.id INTO v_visitor_id
  FROM public.visitors v
  WHERE v.visitor_token_hash = p_caller_token_hash;

  IF v_visitor_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Visitor does not exist' USING ERRCODE = '28000';
  END IF;

  SELECT l.is_under_18 INTO v_is_under_18
  FROM public.learners l
  WHERE l.id = p_learner_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'FORBIDDEN: Learner is not owned by visitor' USING ERRCODE = '42501';
  END IF;

  IF p_attempt_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.exam_attempts ea
      WHERE ea.id = p_attempt_id
        AND ea.visitor_id = v_visitor_id
        AND ea.learner_id = p_learner_id
    ) THEN
      RAISE EXCEPTION 'FORBIDDEN: Learner attempt is not owned by visitor' USING ERRCODE = '42501';
    END IF;
  ELSE
    IF NOT EXISTS (
      SELECT 1
      FROM public.exam_attempts ea
      WHERE ea.visitor_id = v_visitor_id
        AND ea.learner_id = p_learner_id
    ) THEN
      RAISE EXCEPTION 'FORBIDDEN: Learner is not owned by visitor' USING ERRCODE = '42501';
    END IF;
  END IF;

  SELECT g.id INTO v_approved_guardian_id
  FROM public.guardians g
  WHERE g.learner_id = p_learner_id
    AND g.verification_status = 'approved'
  ORDER BY g.verified_at DESC NULLS LAST, g.id DESC
  LIMIT 1;

  SELECT c.action INTO v_latest_career_action
  FROM public.consents c
  JOIN public.consent_texts ct ON ct.id = c.consent_text_id
  JOIN public.consent_purposes cp ON cp.id = ct.purpose_id
  WHERE c.learner_id = p_learner_id
    AND cp.code = 'shd_career'
  ORDER BY c.recorded_at DESC, c.id DESC
  LIMIT 1;

  v_consent_revoked := (v_latest_career_action IS NOT DISTINCT FROM 'revoked');

  SELECT EXISTS (
    SELECT 1
    FROM public.leads ld
    WHERE ld.learner_id = p_learner_id
      AND ld.marketing_opt_out_at IS NOT NULL
  ) INTO v_marketing_opted_out;

  v_is_under_18 := COALESCE(v_is_under_18, false);
  v_marketing_opted_out := COALESCE(v_marketing_opted_out, false);
  v_guardian_ok := (NOT v_is_under_18 OR v_approved_guardian_id IS NOT NULL);
  v_eligible := (v_guardian_ok AND NOT v_consent_revoked AND NOT v_marketing_opted_out);

  RETURN jsonb_build_object(
    'eligible', v_eligible,
    'isUnder18', v_is_under_18,
    'guardianApproved', (v_approved_guardian_id IS NOT NULL),
    'approvedGuardianId', v_approved_guardian_id,
    'consentRevoked', v_consent_revoked,
    'marketingOptedOut', v_marketing_opted_out
  );
END;
$$;

ALTER FUNCTION public.check_learner_career_consent_eligibility(varchar, uuid, uuid) OWNER TO shd_auth_admin;
REVOKE ALL ON FUNCTION public.check_learner_career_consent_eligibility(varchar, uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_learner_career_consent_eligibility(varchar, uuid, uuid) TO shd_app;

--> statement-breakpoint

CREATE OR REPLACE FUNCTION public.record_consent(
  p_caller_token_hash varchar(64),
  p_learner_id uuid,
  p_consent_text_id uuid,
  p_action varchar(16),
  p_capture_method varchar(32),
  p_given_by_guardian_id uuid DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_visitor_id uuid;
  v_is_under_18 boolean;
  v_purpose_code varchar(32);
  v_guardian_status varchar(32);
  v_latest_career_action varchar(16);
  v_marketing_opted_out boolean := false;
  v_consent_id uuid;
  v_ip_hash varchar(64);
BEGIN
  SELECT v.id, v.ip_hash INTO v_visitor_id, v_ip_hash
  FROM public.visitors v
  WHERE v.visitor_token_hash = p_caller_token_hash;

  IF v_visitor_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Visitor does not exist' USING ERRCODE = '28000';
  END IF;

  IF p_action NOT IN ('granted', 'revoked') THEN
    RAISE EXCEPTION 'INVALID_ARGUMENT: Invalid consent action' USING ERRCODE = '22000';
  END IF;

  SELECT l.is_under_18, cp.code
  INTO v_is_under_18, v_purpose_code
  FROM public.learners l
  JOIN public.consent_texts ct ON ct.id = p_consent_text_id
  JOIN public.consent_purposes cp ON cp.id = ct.purpose_id
  WHERE l.id = p_learner_id
    AND EXISTS (
      SELECT 1
      FROM public.exam_attempts ea
      WHERE ea.learner_id = l.id AND ea.visitor_id = v_visitor_id
    );

  IF v_purpose_code IS NULL THEN
    RAISE EXCEPTION 'FORBIDDEN: Learner or consent text is not owned by visitor' USING ERRCODE = '42501';
  END IF;

  IF p_given_by_guardian_id IS NOT NULL THEN
    SELECT g.verification_status INTO v_guardian_status
    FROM public.guardians g
    WHERE g.id = p_given_by_guardian_id AND g.learner_id = p_learner_id;

    IF v_guardian_status IS NULL THEN
      RAISE EXCEPTION 'FORBIDDEN: Guardian does not belong to learner' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF v_is_under_18 = true AND v_purpose_code = 'shd_career' THEN
    IF v_guardian_status IS DISTINCT FROM 'approved' THEN
      RAISE EXCEPTION 'PRECONDITION_FAILED: Career consent requires approved guardian' USING ERRCODE = '22000';
    END IF;
  END IF;

  IF v_purpose_code = 'shd_career' AND p_action = 'granted' THEN
    SELECT c.action INTO v_latest_career_action
    FROM public.consents c
    JOIN public.consent_texts ct2 ON ct2.id = c.consent_text_id
    JOIN public.consent_purposes cp2 ON cp2.id = ct2.purpose_id
    WHERE c.learner_id = p_learner_id
      AND cp2.code = 'shd_career'
    ORDER BY c.recorded_at DESC, c.id DESC
    LIMIT 1;

    SELECT EXISTS (
      SELECT 1
      FROM public.leads ld
      WHERE ld.learner_id = p_learner_id
        AND ld.marketing_opt_out_at IS NOT NULL
    ) INTO v_marketing_opted_out;

    IF COALESCE(v_latest_career_action = 'revoked', false) OR COALESCE(v_marketing_opted_out, false) THEN
      RAISE EXCEPTION 'PRECONDITION_FAILED: Marketing consent has been revoked or opted out' USING ERRCODE = '22000';
    END IF;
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
    p_learner_id,
    p_consent_text_id,
    p_given_by_guardian_id,
    p_action,
    p_capture_method,
    v_ip_hash,
    clock_timestamp()
  )
  RETURNING id INTO v_consent_id;

  RETURN v_consent_id;
END;
$$;

ALTER FUNCTION public.record_consent(varchar, uuid, uuid, varchar, varchar, uuid) OWNER TO shd_auth_admin;
REVOKE ALL ON FUNCTION public.record_consent(varchar, uuid, uuid, varchar, varchar, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_consent(varchar, uuid, uuid, varchar, varchar, uuid) TO shd_app;

--> statement-breakpoint

-- ============================================================================
-- 2. HOTFIX 02: Atomic `start_audio_play()` Counter (Fixes NULL + 1 & Race)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.start_audio_play(
  p_attempt_id uuid,
  p_stimulus_id uuid,
  p_caller_token_hash varchar(64)
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_visitor_id uuid;
  v_version_id uuid;
  v_attempt_status varchar(32);
  v_max_plays integer;
  v_cur_play_count integer := 0;
  v_cur_token varchar(64);
  v_cur_expires timestamptz;
  v_new_token varchar(64);
  v_new_expires timestamptz;
BEGIN
  -- Khóa dòng attempt để tuần tự hóa đồng thời lượt phát đầu tiên và các lần retry song song
  SELECT ea.visitor_id, ea.version_id, ea.status, e.audio_max_plays
  INTO v_visitor_id, v_version_id, v_attempt_status, v_max_plays
  FROM public.exam_attempts ea
  JOIN public.exam_versions ev ON ev.id = ea.version_id
  JOIN public.exams e ON e.id = ev.exam_id
  JOIN public.visitors v ON v.id = ea.visitor_id
  WHERE ea.id = p_attempt_id
    AND v.visitor_token_hash = p_caller_token_hash
  FOR UPDATE OF ea;

  IF v_visitor_id IS NULL THEN
    RAISE EXCEPTION 'FORBIDDEN: Không có quyền truy cập lượt thi' USING ERRCODE = '42501';
  END IF;

  IF v_attempt_status <> 'in_progress' THEN
    RAISE EXCEPTION 'PRECONDITION_FAILED: Lượt thi đã kết thúc' USING ERRCODE = '22000';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.stimuli st
    JOIN public.sections sec ON sec.id = st.section_id
    WHERE st.id = p_stimulus_id
      AND sec.version_id = v_version_id
  ) THEN
    RAISE EXCEPTION 'FORBIDDEN: Tài nguyên âm thanh không thuộc đề thi của lượt thi' USING ERRCODE = '42501';
  END IF;

  v_max_plays := GREATEST(COALESCE(v_max_plays, 2), 1);

  SELECT COALESCE(aap.play_count, 0), aap.current_session_token_hash, aap.expires_at
  INTO v_cur_play_count, v_cur_token, v_cur_expires
  FROM public.attempt_audio_plays aap
  WHERE aap.attempt_id = p_attempt_id
    AND aap.stimulus_id = p_stimulus_id
  FOR UPDATE OF aap;

  IF NOT FOUND THEN
    v_cur_play_count := 0;
    v_cur_token := NULL;
    v_cur_expires := NULL;
  END IF;

  -- Nếu token hiện tại còn hiệu lực (reload/concurrent retry trong cùng phiên nghe), trả nguyên trạng không trừ lượt
  IF v_cur_token IS NOT NULL AND v_cur_expires IS NOT NULL AND clock_timestamp() < v_cur_expires THEN
    RETURN jsonb_build_object(
      'session_token_hash', v_cur_token,
      'play_count', v_cur_play_count,
      'expires_at', v_cur_expires
    );
  END IF;

  IF COALESCE(v_cur_play_count, 0) >= v_max_plays THEN
    RAISE EXCEPTION 'AUDIO_LIMIT_EXCEEDED: Đã hết lượt nghe cho phép' USING ERRCODE = '22000';
  END IF;

  v_new_token := encode(public.gen_random_bytes(32), 'hex');
  v_new_expires := clock_timestamp() + interval '10 minutes';

  INSERT INTO public.attempt_audio_plays (
    attempt_id,
    stimulus_id,
    play_count,
    current_session_token_hash,
    expires_at
  ) VALUES (
    p_attempt_id,
    p_stimulus_id,
    1,
    v_new_token,
    v_new_expires
  )
  ON CONFLICT (attempt_id, stimulus_id) DO UPDATE
  SET play_count = COALESCE(public.attempt_audio_plays.play_count, 0) + 1,
      current_session_token_hash = EXCLUDED.current_session_token_hash,
      expires_at = EXCLUDED.expires_at
  RETURNING play_count, current_session_token_hash, expires_at
  INTO v_cur_play_count, v_cur_token, v_cur_expires;

  RETURN jsonb_build_object(
    'session_token_hash', v_cur_token,
    'play_count', v_cur_play_count,
    'expires_at', v_cur_expires
  );
END;
$$;

ALTER FUNCTION public.start_audio_play(uuid, uuid, varchar) OWNER TO shd_attempt_mgr;
REVOKE ALL ON FUNCTION public.start_audio_play(uuid, uuid, varchar) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.start_audio_play(uuid, uuid, varchar) TO shd_app;

--> statement-breakpoint

-- Khắc phục thiếu quyền đọc cột `total_attempts_count` của `shd_attempt_mgr` khi `start_attempt()` tăng bộ đếm cho visitor quay lại (`UPDATE leads SET total_attempts_count = total_attempts_count + 1`).
GRANT SELECT (total_attempts_count) ON public.leads TO "shd_attempt_mgr";

--> statement-breakpoint

-- ============================================================================
-- 3. Thu hồi CREATE ON SCHEMA public khỏi shd_analytics_owner (Least Privilege)
--    0044 đã hoàn tất ALTER VIEW OWNER TO shd_analytics_owner; từ 0045 trở đi chỉ cần USAGE.
-- ============================================================================

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'shd_analytics_owner') THEN
    REVOKE CREATE ON SCHEMA public FROM "shd_analytics_owner";
    GRANT USAGE ON SCHEMA public TO "shd_analytics_owner";
    IF has_schema_privilege('shd_analytics_owner', 'public', 'CREATE') THEN
      RAISE EXCEPTION 'Không thể thu hồi CREATE ON SCHEMA public từ shd_analytics_owner (current_user=%). Hãy bảo đảm schema public thuộc shd_migrator_owner / DB owner.', current_user;
    END IF;
  END IF;
END $$;
