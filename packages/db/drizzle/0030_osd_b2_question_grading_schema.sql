-- Migration: 0030_osd_b2_question_grading_schema.sql
-- Mở rộng DB Schema & Security Functions hỗ trợ đầy đủ ÖSD B2 (fill_in_blank, multiple_select, tableMatrix, 0.25/0.5đ)
-- Bảo toàn 100% tương thích ngược với B1 và không sửa các migration cũ 0000-0029.

-- 1. Bảo đảm đầy đủ danh mục question_types chuẩn
INSERT INTO question_types (code, name)
VALUES
  ('single_choice', 'Single Choice'),
  ('multiple_choice', 'Multiple Choice'),
  ('binary', 'Binary Choice'),
  ('matching', 'Matching'),
  ('multiple_select', 'Multiple Select'),
  ('fill_in_blank', 'Fill In Blank'),
  ('short_text', 'Short Text')
ON CONFLICT (code) DO UPDATE
SET name = EXCLUDED.name;

-- 2. Mở rộng metadata công khai (không chứa đáp án) và đáp án phụ / quy tắc chuẩn hóa (private trong answer_keys)
ALTER TABLE questions
  ADD COLUMN IF NOT EXISTS metadata jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE stimuli
  ADD COLUMN IF NOT EXISTS metadata jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE answer_keys
  ADD COLUMN IF NOT EXISTS accepted_answers jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS normalize_rule jsonb NOT NULL DEFAULT '{}'::jsonb;

-- 3. Đảm bảo các cột điểm đều là numeric(8, 2) hỗ trợ điểm thập phân 0.25 / 0.50 (không đụng view nếu đã đúng kiểu)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'questions' AND column_name = 'points'
      AND (data_type <> 'numeric' OR numeric_precision <> 8 OR numeric_scale < 2)
  ) THEN
    ALTER TABLE questions ALTER COLUMN points TYPE numeric(8, 2) USING points::numeric(8, 2);
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'results'
      AND column_name IN ('total_score', 'max_possible_score')
      AND (data_type <> 'numeric' OR numeric_precision <> 8 OR numeric_scale < 2)
  ) THEN
    ALTER TABLE results
      ALTER COLUMN total_score TYPE numeric(8, 2) USING total_score::numeric(8, 2),
      ALTER COLUMN max_possible_score TYPE numeric(8, 2) USING max_possible_score::numeric(8, 2);
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'result_section_scores'
      AND column_name IN ('score', 'max_score')
      AND (data_type <> 'numeric' OR numeric_precision <> 8 OR numeric_scale < 2)
  ) THEN
    ALTER TABLE result_section_scores
      ALTER COLUMN score TYPE numeric(8, 2) USING score::numeric(8, 2),
      ALTER COLUMN max_score TYPE numeric(8, 2) USING max_score::numeric(8, 2);
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'result_item_scores'
      AND column_name = 'earned_points'
      AND (data_type <> 'numeric' OR numeric_precision <> 8 OR numeric_scale < 2)
  ) THEN
    ALTER TABLE result_item_scores
      ALTER COLUMN earned_points TYPE numeric(8, 2) USING earned_points::numeric(8, 2);
  END IF;
END;
$$;

-- 4. Cấp quyền đọc question_types cho shd_grader (cùng app/attempt_mgr) và giữ ranh giới bảo mật INV-01 trên answer_keys
GRANT SELECT ON question_types, questions, stimuli TO shd_app, shd_attempt_mgr, shd_grader;
REVOKE ALL ON answer_keys FROM shd_app, shd_worker, shd_staff_api, shd_readonly;
GRANT SELECT ON answer_keys TO shd_grader;

-- 5. Cập nhật trigger kiểm tra answer_keys cho fill_in_blank, short_text và multiple_select
CREATE OR REPLACE FUNCTION trg_check_answer_key_option()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_type_code text;
  v_selected_tokens text[];
BEGIN
  IF NEW.correct_option_label IS NULL OR length(btrim(NEW.correct_option_label)) = 0 THEN
    RAISE EXCEPTION 'INVALID_ARGUMENT: Answer key cannot be empty' USING ERRCODE = '22000';
  END IF;

  IF NEW.accepted_answers IS NULL OR jsonb_typeof(NEW.accepted_answers) <> 'array' THEN
    RAISE EXCEPTION 'INVALID_ARGUMENT: accepted_answers must be a JSON array' USING ERRCODE = '22000';
  END IF;

  IF NEW.normalize_rule IS NULL OR jsonb_typeof(NEW.normalize_rule) <> 'object' THEN
    RAISE EXCEPTION 'INVALID_ARGUMENT: normalize_rule must be a JSON object' USING ERRCODE = '22000';
  END IF;

  SELECT qt.code
  INTO v_type_code
  FROM questions q
  JOIN question_types qt ON qt.id = q.type_id
  WHERE q.id = NEW.question_id;

  IF v_type_code IN ('short_text', 'fill_in_blank') THEN
    RETURN NEW;
  END IF;

  IF v_type_code = 'multiple_select' THEN
    v_selected_tokens := ARRAY(
      SELECT btrim(tok)
      FROM unnest(regexp_split_to_array(NEW.correct_option_label, '[,;]')) AS tok
    );

    IF array_length(v_selected_tokens, 1) IS NULL OR EXISTS (
      SELECT 1
      FROM unnest(v_selected_tokens) AS tok
      WHERE length(tok) = 0
         OR NOT EXISTS (
           SELECT 1
           FROM question_options qo
           WHERE qo.question_id = NEW.question_id AND qo.option_label = tok
         )
    ) THEN
      RAISE EXCEPTION 'INVALID_ARGUMENT: Answer key options do not belong to question %', NEW.question_id
        USING ERRCODE = '22000';
    END IF;

    RETURN NEW;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM question_options
    WHERE question_id = NEW.question_id AND option_label = NEW.correct_option_label
  ) THEN
    RAISE EXCEPTION 'INVALID_ARGUMENT: Answer key option does not belong to question %', NEW.question_id
      USING ERRCODE = '22000';
  END IF;

  RETURN NEW;
END;
$$;

-- 6. Cập nhật save_attempt_answer cho phép chuỗi tự do (fill_in_blank/short_text <= 500 ký tự) và danh sách đáp án (multiple_select)
CREATE OR REPLACE FUNCTION save_attempt_answer(
  p_caller_token_hash varchar,
  p_attempt_id uuid,
  p_question_id uuid,
  p_selected_option_label varchar,
  p_expected_revision integer,
  p_time_spent_seconds integer DEFAULT 0
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_visitor_id uuid;
  v_status varchar(32);
  v_expires_at timestamptz;
  v_version_id uuid;
  v_question_type text;
  v_selected_tokens text[];
  v_current_revision integer;
  v_new_revision integer;
BEGIN
  SELECT ea.visitor_id, ea.status, ea.expires_at, ea.version_id
  INTO v_visitor_id, v_status, v_expires_at, v_version_id
  FROM exam_attempts ea
  JOIN visitors v ON v.id = ea.visitor_id
  WHERE ea.id = p_attempt_id AND v.visitor_token_hash = p_caller_token_hash
  FOR UPDATE;

  IF v_visitor_id IS NULL THEN
    RAISE EXCEPTION 'FORBIDDEN: Attempt does not belong to visitor' USING ERRCODE = '42501';
  END IF;

  IF v_status <> 'in_progress' OR clock_timestamp() > v_expires_at THEN
    RAISE EXCEPTION 'ATTEMPT_EXPIRED: Attempt is no longer writable' USING ERRCODE = '22000';
  END IF;

  SELECT qt.code
  INTO v_question_type
  FROM questions q
  JOIN question_types qt ON qt.id = q.type_id
  WHERE q.id = p_question_id AND q.version_id = v_version_id;

  IF v_question_type IS NULL THEN
    RAISE EXCEPTION 'INVALID_ARGUMENT: Question does not belong to attempt version' USING ERRCODE = '22000';
  END IF;

  IF p_selected_option_label IS NOT NULL THEN
    IF v_question_type IN ('short_text', 'fill_in_blank') THEN
      IF length(btrim(p_selected_option_label)) = 0 OR char_length(p_selected_option_label) > 500 THEN
        RAISE EXCEPTION 'INVALID_ARGUMENT: Text answer must be between 1 and 500 characters' USING ERRCODE = '22000';
      END IF;
    ELSIF v_question_type = 'multiple_select' THEN
      IF length(btrim(p_selected_option_label)) = 0 THEN
        RAISE EXCEPTION 'INVALID_ARGUMENT: Selected option cannot be empty' USING ERRCODE = '22000';
      END IF;

      v_selected_tokens := ARRAY(
        SELECT btrim(tok)
        FROM unnest(regexp_split_to_array(p_selected_option_label, '[,;]')) AS tok
      );

      IF array_length(v_selected_tokens, 1) IS NULL OR EXISTS (
        SELECT 1
        FROM unnest(v_selected_tokens) AS tok
        WHERE length(tok) = 0
           OR NOT EXISTS (
             SELECT 1
             FROM question_options qo
             WHERE qo.question_id = p_question_id AND qo.option_label = tok
           )
      ) THEN
        RAISE EXCEPTION 'INVALID_ARGUMENT: Selected option does not belong to question' USING ERRCODE = '22000';
      END IF;
    ELSE
      IF length(p_selected_option_label) = 0 OR NOT EXISTS (
        SELECT 1
        FROM question_options
        WHERE question_id = p_question_id AND option_label = p_selected_option_label
      ) THEN
        RAISE EXCEPTION 'INVALID_ARGUMENT: Selected option does not belong to question' USING ERRCODE = '22000';
      END IF;
    END IF;
  END IF;

  IF p_expected_revision IS NULL OR p_expected_revision < 0 OR p_time_spent_seconds IS NULL OR p_time_spent_seconds < 0 THEN
    RAISE EXCEPTION 'INVALID_ARGUMENT: Revision and time spent must be non-negative' USING ERRCODE = '22000';
  END IF;

  SELECT revision
  INTO v_current_revision
  FROM attempt_answers
  WHERE attempt_id = p_attempt_id AND question_id = p_question_id
  FOR UPDATE;

  IF COALESCE(v_current_revision, 0) <> p_expected_revision THEN
    RAISE EXCEPTION 'REVISION_CONFLICT: Expected revision does not match stored answer state' USING ERRCODE = '40001';
  END IF;

  v_new_revision := p_expected_revision + 1;

  INSERT INTO attempt_answers (attempt_id, question_id, selected_option_label, revision, answered_at)
  VALUES (p_attempt_id, p_question_id, p_selected_option_label, v_new_revision, clock_timestamp())
  ON CONFLICT (attempt_id, question_id) DO UPDATE
  SET selected_option_label = EXCLUDED.selected_option_label,
      revision = EXCLUDED.revision,
      answered_at = EXCLUDED.answered_at;

  RETURN jsonb_build_object(
    'questionId', p_question_id,
    'revision', v_new_revision,
    'savedAt', clock_timestamp()
  );
END;
$$;

ALTER FUNCTION save_attempt_answer(varchar, uuid, uuid, varchar, integer, integer) OWNER TO shd_attempt_mgr;
REVOKE ALL ON FUNCTION save_attempt_answer(varchar, uuid, uuid, varchar, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION save_attempt_answer(varchar, uuid, uuid, varchar, integer, integer) TO shd_app;

-- 7. Cập nhật load_grading_snapshot(uuid) bổ sung questionType, acceptedAnswers, normalizeRule cho Worker/Grader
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
    ), '[]'::jsonb)
  ) INTO v_snapshot;

  RETURN v_snapshot;
END;
$$;

ALTER FUNCTION load_grading_snapshot(uuid) OWNER TO shd_grader;
REVOKE ALL ON FUNCTION load_grading_snapshot(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION load_grading_snapshot(uuid) TO shd_worker;
GRANT EXECUTE ON FUNCTION load_grading_snapshot(uuid) TO shd_attempt_mgr;
