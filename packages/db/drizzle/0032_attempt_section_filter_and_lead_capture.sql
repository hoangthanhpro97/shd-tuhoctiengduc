-- Migration: 0032_attempt_section_filter_and_lead_capture.sql
-- Lưu section_filter ('all' | 'lesen' | 'hoeren') trên exam_attempts cho phiên luyện từng kỹ năng
-- và tự động đồng bộ lead học viên thật sang bảng leads để Dashboard & CRM Admin nhận dữ liệu trực tiếp.

-- 1. Cột section_filter trên exam_attempts
ALTER TABLE exam_attempts
  ADD COLUMN IF NOT EXISTS section_filter varchar(16) NOT NULL DEFAULT 'all';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_exam_attempts_section_filter'
  ) THEN
    ALTER TABLE exam_attempts
      ADD CONSTRAINT chk_exam_attempts_section_filter
      CHECK (section_filter IN ('all', 'lesen', 'hoeren'));
  END IF;
END;
$$;

-- 2. Bảo đảm danh mục chuẩn cho learning_goals & persona_types và quyền đọc/ghi của hàm SECURITY DEFINER
INSERT INTO learning_goals (code, name, is_active)
VALUES
  ('ausbildung', 'Du học nghề Đức', true),
  ('career_18b', 'Chương trình §18b', true),
  ('intensive', 'Lớp Cấp tốc', true),
  ('certificate', 'Chứng chỉ B1/B2', true)
ON CONFLICT (code) DO UPDATE
SET name = EXCLUDED.name,
    is_active = true;

INSERT INTO persona_types (code, name, is_active)
VALUES
  ('student_under18', 'Học sinh dưới 18 tuổi', true),
  ('university', 'Sinh viên', true),
  ('worker', 'Người đi làm', true),
  ('parent', 'Phụ huynh', true)
ON CONFLICT (code) DO UPDATE
SET name = EXCLUDED.name,
    is_active = true;

GRANT SELECT ON skills TO shd_attempt_mgr, shd_grader, shd_app;
GRANT SELECT ON learning_goals, persona_types TO shd_auth_admin, shd_app, shd_staff_api, shd_readonly;
GRANT SELECT, INSERT, UPDATE ON leads, lead_signals TO shd_auth_admin;
GRANT SELECT ON leads, learners, lead_signals, crm_links TO shd_staff_api, shd_readonly;
GRANT SELECT, INSERT, UPDATE ON crm_links TO shd_staff_api;

-- 3. Cập nhật start_attempt hỗ trợ p_section_filter ('all' | 'lesen' | 'hoeren')
-- Drop signature 3 tham số cũ để tránh xung đột overload DEFAULT
DROP FUNCTION IF EXISTS start_attempt(varchar, uuid, varchar);

CREATE OR REPLACE FUNCTION start_attempt(
  p_caller_token_hash varchar(64),
  p_version_id uuid,
  p_mode varchar(16) DEFAULT 'exam',
  p_section_filter varchar(16) DEFAULT 'all'
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_visitor_id uuid;
  v_exam_id uuid;
  v_version_status varchar(32);
  v_time_limit integer;
  v_section_filter varchar(16);
  v_effective_time_limit integer;
  v_attempt_id uuid;
  v_lead_id uuid;
  v_learner_id uuid;
BEGIN
  SELECT id INTO v_visitor_id
  FROM visitors
  WHERE visitor_token_hash = p_caller_token_hash;

  IF v_visitor_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Visitor không tồn tại' USING ERRCODE = '28000';
  END IF;

  v_section_filter := lower(btrim(COALESCE(p_section_filter, 'all')));
  IF v_section_filter NOT IN ('all', 'lesen', 'hoeren') THEN
    RAISE EXCEPTION 'INVALID_ARGUMENT: section_filter không hợp lệ (%)' , p_section_filter USING ERRCODE = '22000';
  END IF;

  SELECT ev.exam_id, ev.status, e.time_limit_seconds
  INTO v_exam_id, v_version_status, v_time_limit
  FROM exam_versions ev
  JOIN exams e ON ev.exam_id = e.id
  WHERE ev.id = p_version_id;

  IF v_version_status IS DISTINCT FROM 'published' THEN
    RAISE EXCEPTION 'PRECONDITION_FAILED: Đề thi chưa được xuất bản' USING ERRCODE = '22000';
  END IF;

  IF v_section_filter = 'all' THEN
    v_effective_time_limit := v_time_limit;
  ELSE
    SELECT COALESCE(NULLIF(SUM(s.time_limit_seconds)::integer, 0), v_time_limit)
    INTO v_effective_time_limit
    FROM sections s
    JOIN skills sk ON sk.id = s.skill_id
    WHERE s.version_id = p_version_id
      AND lower(sk.code) = v_section_filter;
  END IF;

  INSERT INTO exam_attempts (
    version_id, visitor_id, mode, section_filter, status, started_at, expires_at
  ) VALUES (
    p_version_id,
    v_visitor_id,
    p_mode,
    v_section_filter,
    'in_progress',
    clock_timestamp(),
    clock_timestamp() + (v_effective_time_limit || ' seconds')::interval
  ) RETURNING id INTO v_attempt_id;

  INSERT INTO attempt_entitlements (attempt_id, full_solution_unlocked)
  VALUES (v_attempt_id, false);

  -- Tra cứu learner và cập nhật lead nếu visitor đã từng gắn với lead
  SELECT l.id, l.learner_id INTO v_lead_id, v_learner_id
  FROM leads l
  JOIN exam_attempts ea ON ea.learner_id = l.learner_id
  WHERE ea.visitor_id = v_visitor_id
  LIMIT 1;

  IF v_lead_id IS NOT NULL THEN
    UPDATE leads
    SET latest_attempt_id = v_attempt_id,
        total_attempts_count = total_attempts_count + 1
    WHERE id = v_lead_id;
  END IF;

  RETURN v_attempt_id;
END;
$$;

ALTER FUNCTION start_attempt(varchar, uuid, varchar, varchar) OWNER TO shd_attempt_mgr;
REVOKE ALL ON FUNCTION start_attempt(varchar, uuid, varchar, varchar) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION start_attempt(varchar, uuid, varchar, varchar) TO shd_app;

-- 4. Cập nhật get_attempt_state trả thêm sectionFilter
CREATE OR REPLACE FUNCTION get_attempt_state(
  p_caller_token_hash varchar(64),
  p_attempt_id uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_state jsonb;
BEGIN
  SELECT jsonb_build_object(
    'attemptId', ea.id,
    'examId', e.code,
    'slug', e.slug,
    'versionId', ea.version_id,
    'mode', ea.mode,
    'sectionFilter', ea.section_filter,
    'status', ea.status,
    'startedAt', ea.started_at,
    'expiresAt', ea.expires_at,
    'serverNow', clock_timestamp(),
    'answers', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'questionId', q.source_question_id,
        'selectedOption', aa.selected_option_label,
        'revision', aa.revision,
        'answeredAt', aa.answered_at
      ) ORDER BY q.question_order)
      FROM attempt_answers aa
      JOIN questions q ON q.id = aa.question_id
      WHERE aa.attempt_id = ea.id
    ), '[]'::jsonb)
  ) INTO v_state
  FROM exam_attempts ea
  JOIN visitors v ON v.id = ea.visitor_id
  JOIN exam_versions ev ON ev.id = ea.version_id
  JOIN exams e ON e.id = ev.exam_id
  WHERE ea.id = p_attempt_id AND v.visitor_token_hash = p_caller_token_hash;

  IF v_state IS NULL THEN
    RAISE EXCEPTION 'FORBIDDEN: Attempt does not belong to visitor' USING ERRCODE = '42501';
  END IF;
  RETURN v_state;
END;
$$;

ALTER FUNCTION get_attempt_state(varchar, uuid) OWNER TO shd_attempt_mgr;
REVOKE ALL ON FUNCTION get_attempt_state(varchar, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION get_attempt_state(varchar, uuid) TO shd_app;

-- 5. Cập nhật load_grading_snapshot lọc section theo section_filter (giữ nguyên toàn bộ trường ÖSD B2 của migration 0030)
CREATE OR REPLACE FUNCTION load_grading_snapshot(p_attempt_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_attempt record;
  v_snapshot jsonb;
BEGIN
  SELECT
    ea.id,
    ea.status,
    ea.section_filter,
    ea.version_id,
    ea.expires_at,
    ev.exam_id,
    e.code AS exam_code,
    e.passing_percentage,
    e.benchmark_scale_config,
    l.code AS level_code
  INTO v_attempt
  FROM exam_attempts ea
  JOIN exam_versions ev ON ev.id = ea.version_id
  JOIN exams e ON e.id = ev.exam_id
  JOIN levels l ON l.id = e.level_id
  WHERE ea.id = p_attempt_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: Attempt does not exist' USING ERRCODE = 'P0002';
  END IF;

  IF v_attempt.status NOT IN ('submitted', 'graded') THEN
    RAISE EXCEPTION 'PRECONDITION_FAILED: Attempt must be submitted before grading' USING ERRCODE = '22000';
  END IF;

  SELECT jsonb_build_object(
    'attemptId', v_attempt.id,
    'status', v_attempt.status,
    'versionId', v_attempt.version_id,
    'examId', v_attempt.exam_id,
    'examCode', v_attempt.exam_code,
    'levelCode', v_attempt.level_code,
    'expiresAt', v_attempt.expires_at,
    'passingPercentage', v_attempt.passing_percentage,
    'scoringPolicy', COALESCE(v_attempt.benchmark_scale_config -> 'scoringPolicy', '{}'::jsonb),
    'sections', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'sectionId', s.id,
          'sourceSectionId', s.source_section_id,
          'skill', sk.code,
          'sectionOrder', s.section_order,
          'maxScore', COALESCE((
            SELECT SUM(q.points)
            FROM questions q
            WHERE q.section_id = s.id AND q.version_id = v_attempt.version_id
          ), 0),
          'questions', COALESCE((
            SELECT jsonb_agg(
              jsonb_build_object(
                'questionId', q.id,
                'sourceQuestionId', q.source_question_id,
                'questionType', qt.code,
                'order', q.question_order,
                'part', q.part_number,
                'points', q.points,
                'selectedOption', aa.selected_option_label,
                'correctOption', ak.correct_option_label,
                'acceptedAnswers', COALESCE(ak.accepted_answers, '[]'::jsonb),
                'normalizeRule', COALESCE(ak.normalize_rule, '{}'::jsonb),
                'citation', ak.citation,
                'trapExplanationVi', ak.trap_explanation_vi,
                'tags', ak.tags
              ) ORDER BY q.question_order
            )
            FROM questions q
            JOIN question_types qt ON qt.id = q.type_id
            JOIN answer_keys ak ON ak.question_id = q.id
            LEFT JOIN attempt_answers aa
              ON aa.question_id = q.id AND aa.attempt_id = p_attempt_id
            WHERE q.section_id = s.id AND q.version_id = v_attempt.version_id
          ), '[]'::jsonb)
        ) ORDER BY s.section_order
      )
      FROM sections s
      JOIN skills sk ON sk.id = s.skill_id
      WHERE s.version_id = v_attempt.version_id
        AND (
          COALESCE(v_attempt.section_filter, 'all') = 'all'
          OR lower(sk.code) = lower(v_attempt.section_filter)
        )
    ), '[]'::jsonb)
  ) INTO v_snapshot;

  RETURN v_snapshot;
END;
$$;

ALTER FUNCTION load_grading_snapshot(uuid) OWNER TO shd_grader;
REVOKE ALL ON FUNCTION load_grading_snapshot(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION load_grading_snapshot(uuid) TO shd_worker;
GRANT EXECUTE ON FUNCTION load_grading_snapshot(uuid) TO shd_attempt_mgr;

-- 6. Hàm SECURITY DEFINER tạo/cập nhật lead thật khi học viên điền Lead Gate
CREATE OR REPLACE FUNCTION upsert_learner_lead(
  p_caller_token_hash varchar(64),
  p_attempt_id uuid,
  p_learner_id uuid,
  p_learning_target text DEFAULT 'B1'
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_visitor_id uuid;
  v_age_group varchar(32);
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

  v_target := lower(btrim(COALESCE(p_learning_target, '')));
  IF v_target LIKE '%ausbildung%' OR v_target LIKE '%du hoc%' OR v_target LIKE '%học nghề%' OR v_target LIKE '%nghe%' OR v_target LIKE '%nghề%' THEN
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
    total_attempts_count,
    last_temperature_calculated_at
  ) VALUES (
    p_learner_id,
    p_attempt_id,
    v_goal_id,
    '1_3m',
    v_persona_id,
    v_temperature,
    v_attempts_count,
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
    total_attempts_count = GREATEST(leads.total_attempts_count, EXCLUDED.total_attempts_count),
    last_temperature_calculated_at = clock_timestamp()
  RETURNING id INTO v_lead_id;

  RETURN v_lead_id;
END;
$$;

ALTER FUNCTION upsert_learner_lead(varchar, uuid, uuid, text) OWNER TO shd_auth_admin;
REVOKE ALL ON FUNCTION upsert_learner_lead(varchar, uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION upsert_learner_lead(varchar, uuid, uuid, text) TO shd_app;
