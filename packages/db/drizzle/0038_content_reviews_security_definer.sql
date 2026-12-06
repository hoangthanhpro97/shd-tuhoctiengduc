-- Migration: 0038_content_reviews_security_definer.sql
-- WP07: Bao toan Zero-Direct-Write (INV-34) tren bang content_reviews qua ham SECURITY DEFINER.

REVOKE INSERT, UPDATE, DELETE ON TABLE "content_reviews" FROM shd_staff_api;
REVOKE INSERT, UPDATE, DELETE ON TABLE "content_reviews" FROM shd_app;
REVOKE INSERT, UPDATE, DELETE ON TABLE "content_reviews" FROM shd_worker;

CREATE OR REPLACE FUNCTION record_draft_content_review(
    p_draft_id uuid,
    p_version_id uuid DEFAULT NULL,
    p_reviewer_type varchar(16) DEFAULT 'ai',
    p_reviewer_email varchar(160) DEFAULT NULL,
    p_reviewer_id uuid DEFAULT NULL,
    p_review_status varchar(32) DEFAULT 'approved',
    p_feedback_notes text DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_staff_id uuid;
    v_review_id uuid;
BEGIN
    IF p_reviewer_type = 'teacher' THEN
        SELECT id INTO v_staff_id
          FROM staff_users
         WHERE ((p_reviewer_id IS NOT NULL AND id = p_reviewer_id)
                OR (p_reviewer_email IS NOT NULL AND lower(email) = lower(p_reviewer_email)))
           AND is_active = true
         LIMIT 1;
    END IF;

    INSERT INTO content_reviews (
        version_id,
        draft_id,
        reviewer_type,
        reviewer_id,
        reviewer_email,
        review_status,
        feedback_notes
    ) VALUES (
        p_version_id,
        p_draft_id,
        p_reviewer_type,
        v_staff_id,
        CASE WHEN p_reviewer_type = 'teacher' THEN COALESCE(NULLIF(btrim(p_reviewer_email), ''), 'staff@shd.edu.vn') ELSE NULL END,
        p_review_status,
        p_feedback_notes
    )
    RETURNING id INTO v_review_id;

    RETURN v_review_id;
END;
$$;

ALTER FUNCTION record_draft_content_review(uuid, uuid, varchar, varchar, uuid, varchar, text) OWNER TO shd_exam_admin;
REVOKE ALL ON FUNCTION record_draft_content_review(uuid, uuid, varchar, varchar, uuid, varchar, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION record_draft_content_review(uuid, uuid, varchar, varchar, uuid, varchar, text) TO shd_staff_api;
