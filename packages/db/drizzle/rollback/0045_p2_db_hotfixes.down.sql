-- Rollback script for Migration 0045_p2_db_hotfixes.sql
-- Đưa DB trở về đúng trạng thái cuối Migration 0044 trên môi trường kiểm thử cô lập.

DROP FUNCTION IF EXISTS public.check_learner_career_consent_eligibility(varchar, uuid, uuid);

-- Khôi phục nguyên bản record_consent của Migration 0010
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
    v_consent_id uuid;
    v_ip_hash varchar(64);
BEGIN
    SELECT id, ip_hash INTO v_visitor_id, v_ip_hash FROM visitors WHERE visitor_token_hash = p_caller_token_hash;
    IF v_visitor_id IS NULL THEN
        RAISE EXCEPTION 'UNAUTHORIZED: Visitor does not exist' USING ERRCODE = '28000';
    END IF;
    IF p_action NOT IN ('granted', 'revoked') THEN
        RAISE EXCEPTION 'INVALID_ARGUMENT: Invalid consent action' USING ERRCODE = '22000';
    END IF;

    SELECT l.is_under_18, cp.code
    INTO v_is_under_18, v_purpose_code
    FROM learners l
    JOIN consent_texts ct ON ct.id = p_consent_text_id
    JOIN consent_purposes cp ON cp.id = ct.purpose_id
    WHERE l.id = p_learner_id
      AND EXISTS (
          SELECT 1 FROM exam_attempts ea WHERE ea.learner_id = l.id AND ea.visitor_id = v_visitor_id
      );

    IF v_purpose_code IS NULL THEN
        RAISE EXCEPTION 'FORBIDDEN: Learner or consent text is not owned by visitor' USING ERRCODE = '42501';
    END IF;

    IF p_given_by_guardian_id IS NOT NULL THEN
        SELECT verification_status INTO v_guardian_status
        FROM guardians
        WHERE id = p_given_by_guardian_id AND learner_id = p_learner_id;
        IF v_guardian_status IS NULL THEN
            RAISE EXCEPTION 'FORBIDDEN: Guardian does not belong to learner' USING ERRCODE = '42501';
        END IF;
    END IF;

    IF v_is_under_18 = true AND v_purpose_code = 'shd_career' THEN
        IF v_guardian_status IS DISTINCT FROM 'approved' THEN
            RAISE EXCEPTION 'PRECONDITION_FAILED: Career consent requires approved guardian' USING ERRCODE = '22000';
        END IF;
    END IF;

    INSERT INTO consents (learner_id, consent_text_id, given_by_guardian_id, action, capture_method, user_ip_hash, recorded_at)
    VALUES (p_learner_id, p_consent_text_id, p_given_by_guardian_id, p_action, p_capture_method, v_ip_hash, clock_timestamp())
    RETURNING id INTO v_consent_id;
    RETURN v_consent_id;
END;
$$;

ALTER FUNCTION public.record_consent(varchar, uuid, uuid, varchar, varchar, uuid) OWNER TO shd_auth_admin;
REVOKE ALL ON FUNCTION public.record_consent(varchar, uuid, uuid, varchar, varchar, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_consent(varchar, uuid, uuid, varchar, varchar, uuid) TO shd_app;

-- Khôi phục nguyên bản start_audio_play của Migration 0003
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
    v_max_plays integer;
    v_cur_play_count integer := 0;
    v_cur_token varchar(64);
    v_cur_expires timestamptz;
    v_new_token varchar(64);
    v_new_expires timestamptz;
BEGIN
    SELECT ea.visitor_id, e.audio_max_plays
    INTO v_visitor_id, v_max_plays
    FROM exam_attempts ea
    JOIN exam_versions ev ON ev.id = ea.version_id
    JOIN exams e ON e.id = ev.exam_id
    JOIN visitors v ON v.id = ea.visitor_id
    WHERE ea.id = p_attempt_id AND v.visitor_token_hash = p_caller_token_hash;

    IF v_visitor_id IS NULL THEN
        RAISE EXCEPTION 'FORBIDDEN: Không có quyền truy cập lượt thi' USING ERRCODE = '42501';
    END IF;

    SELECT play_count, current_session_token_hash, expires_at
    INTO v_cur_play_count, v_cur_token, v_cur_expires
    FROM attempt_audio_plays
    WHERE attempt_id = p_attempt_id AND stimulus_id = p_stimulus_id;

    IF v_cur_token IS NOT NULL AND clock_timestamp() < v_cur_expires THEN
        RETURN jsonb_build_object(
            'session_token_hash', v_cur_token,
            'play_count', v_cur_play_count,
            'expires_at', v_cur_expires
        );
    END IF;

    IF v_cur_play_count >= v_max_plays THEN
        RAISE EXCEPTION 'AUDIO_LIMIT_EXCEEDED: Đã hết lượt nghe cho phép' USING ERRCODE = '22000';
    END IF;

    v_new_token := encode(gen_random_bytes(32), 'hex');
    v_new_expires := clock_timestamp() + interval '10 minutes';
    v_cur_play_count := v_cur_play_count + 1;

    INSERT INTO attempt_audio_plays (attempt_id, stimulus_id, play_count, current_session_token_hash, expires_at)
    VALUES (p_attempt_id, p_stimulus_id, v_cur_play_count, v_new_token, v_new_expires)
    ON CONFLICT (attempt_id, stimulus_id) DO UPDATE
    SET play_count = v_cur_play_count,
        current_session_token_hash = v_new_token,
        expires_at = v_new_expires;

    RETURN jsonb_build_object(
        'session_token_hash', v_new_token,
        'play_count', v_cur_play_count,
        'expires_at', v_new_expires
    );
END;
$$;

ALTER FUNCTION public.start_audio_play(uuid, uuid, varchar) OWNER TO shd_attempt_mgr;
REVOKE ALL ON FUNCTION public.start_audio_play(uuid, uuid, varchar) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.start_audio_play(uuid, uuid, varchar) TO shd_app;

REVOKE SELECT (total_attempts_count) ON public.leads FROM "shd_attempt_mgr";

-- Khôi phục CREATE ON SCHEMA public cho shd_analytics_owner khớp trạng thái cuối 0044
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'shd_analytics_owner') THEN
    GRANT USAGE, CREATE ON SCHEMA public TO "shd_analytics_owner";
  END IF;
END $$;

DELETE FROM "__shd_migrations" WHERE "name" = '0045_p2_db_hotfixes.sql';
