import 'server-only';
import { normalizeAdminRole, type AdminUser } from '../roles';
import type { AdminAuditRecord } from './audit';
import { getAdminPool } from './db';
import { CmsDraftError } from './exam-drafts-service';

export interface ExamVersionSectionSummary {
  sectionOrder: number;
  sourceSectionId: string;
  skillCode: string;
  title: string;
  questionCount: number;
  totalPoints: number;
}

export interface ExamVersionItem {
  id: string;
  examId: string;
  versionNumber: number;
  status: 'draft' | 'ai_checked' | 'teacher_approved' | 'published' | 'archived';
  contentHash: string | null;
  publishedAt: string | null;
  createdAt: string;
  sectionCount: number;
  lesenCount: number;
  hoerenCount: number;
  totalQuestions: number;
  totalPoints: number;
  totalAttempts: number;
  inProgressAttempts: number;
  latestReview: {
    reviewerType: 'ai' | 'teacher';
    reviewerEmail: string | null;
    reviewStatus: string;
    feedbackNotes: string | null;
    createdAt: string;
  } | null;
  sections: ExamVersionSectionSummary[];
}

export interface ExamVersionHistoryPayload {
  exam: {
    id: string;
    code: string;
    slug: string;
    title: string;
    providerFormat: string;
    cefrLevel: string;
    durationMinutes: number;
    passingPercentage: number;
    isActive: boolean;
    linkedDraftId: string | null;
  };
  versions: ExamVersionItem[];
  auditLogs: AdminAuditRecord[];
}

export interface RollbackExamVersionResult {
  examId: string;
  examSlug: string;
  sourceVersionId: string;
  sourceVersionNumber: number;
  archivedVersionIds: string[];
  newVersionId: string;
  newVersionNumber: number;
  clonedQuestionCount: number;
}

export interface UnpublishExamVersionResult {
  examId: string;
  examSlug: string;
  archivedVersionIds: string[];
  archivedVersionNumbers: number[];
}

export async function getExamVersionsHistory(examId: string): Promise<ExamVersionHistoryPayload> {
  const pool = getAdminPool();

  const examRes = await pool.query<{
    id: string;
    code: string;
    slug: string;
    title: string;
    provider_format: string;
    cefr_level: string;
    duration_minutes: number;
    passing_percentage: string | number;
    is_active: boolean;
    linked_draft_id: string | null;
  }>(
    `SELECT e.id,
            e.code,
            e.slug,
            e.title,
            e.provider_format,
            l.code AS cefr_level,
            ROUND(e.time_limit_seconds / 60.0)::int AS duration_minutes,
            e.passing_percentage,
            e.is_active,
            (
              SELECT d.id
                FROM admin_exam_drafts d
               WHERE d.published_exam_id = e.id OR d.slug = e.slug
               ORDER BY d.updated_at DESC
               LIMIT 1
            ) AS linked_draft_id
       FROM exams e
       JOIN levels l ON l.id = e.level_id
      WHERE e.id = $1
      LIMIT 1`,
    [examId],
  );
  const examRow = examRes.rows[0];
  if (!examRow) {
    throw new CmsDraftError(404, 'NOT_FOUND', 'Không tìm thấy đề thi trên Neon DB.');
  }

  const [versionsRes, sectionMetricsRes, reviewsRes, auditRes] = await Promise.all([
    pool.query<{
      id: string;
      exam_id: string;
      version_number: number;
      status: ExamVersionItem['status'];
      content_hash: string | null;
      published_at: Date | string | null;
      created_at: Date | string;
      total_attempts: number;
      in_progress_attempts: number;
    }>(
      `SELECT ev.id,
              ev.exam_id,
              ev.version_number,
              ev.status,
              ev.content_hash,
              ev.published_at,
              ev.created_at,
              COALESCE((
                SELECT COUNT(*)::int FROM exam_attempts ea WHERE ea.version_id = ev.id
              ), 0) AS total_attempts,
              COALESCE((
                SELECT COUNT(*)::int FROM exam_attempts ea
                 WHERE ea.version_id = ev.id AND ea.status = 'in_progress'
              ), 0) AS in_progress_attempts
         FROM exam_versions ev
        WHERE ev.exam_id = $1
        ORDER BY ev.version_number DESC`,
      [examId],
    ),
    pool.query<{
      version_id: string;
      section_order: number;
      source_section_id: string;
      skill_code: string;
      title: string;
      question_count: number;
      total_points: string | number;
    }>(
      `SELECT sc.version_id,
              sc.section_order,
              sc.source_section_id,
              sk.code AS skill_code,
              sc.title,
              COUNT(q.id)::int AS question_count,
              COALESCE(SUM(q.points), 0)::numeric(10,2) AS total_points
         FROM sections sc
         JOIN exam_versions ev ON ev.id = sc.version_id
         JOIN skills sk ON sk.id = sc.skill_id
         LEFT JOIN questions q ON q.section_id = sc.id
        WHERE ev.exam_id = $1
        GROUP BY sc.id, sc.version_id, sc.section_order, sc.source_section_id, sk.code, sc.title
        ORDER BY sc.section_order ASC`,
      [examId],
    ),
    pool.query<{
      version_id: string;
      reviewer_type: 'ai' | 'teacher';
      reviewer_email: string | null;
      staff_email: string | null;
      review_status: string;
      feedback_notes: string | null;
      created_at: Date | string;
    }>(
      `SELECT DISTINCT ON (cr.version_id)
              cr.version_id,
              cr.reviewer_type,
              cr.reviewer_email,
              su.email AS staff_email,
              cr.review_status,
              cr.feedback_notes,
              cr.created_at
         FROM content_reviews cr
         JOIN exam_versions ev ON ev.id = cr.version_id
         LEFT JOIN staff_users su ON su.id = cr.reviewer_id
        WHERE ev.exam_id = $1
        ORDER BY cr.version_id, cr.created_at DESC`,
      [examId],
    ),
    pool.query<{
      id: string;
      actor_email: string;
      actor_role: string;
      action: AdminAuditRecord['action'];
      target_type: string;
      target_id: string;
      metadata: Record<string, unknown>;
      created_at: Date | string;
    }>(
      `SELECT id, actor_email, actor_role, action, target_type, target_id, metadata, created_at
         FROM admin_audit_logs
        WHERE action IN ('PUBLISH_EXAM_DRAFT', 'ROLLBACK_EXAM_VERSION', 'UNPUBLISH_EXAM_VERSION')
          AND (target_id = $1 OR metadata->>'examId' = $1)
        ORDER BY created_at DESC
        LIMIT 30`,
      [examId],
    ),
  ]);

  const sectionsByVersion = new Map<string, ExamVersionSectionSummary[]>();
  for (const row of sectionMetricsRes.rows) {
    const list = sectionsByVersion.get(row.version_id) ?? [];
    list.push({
      sectionOrder: row.section_order,
      sourceSectionId: row.source_section_id,
      skillCode: row.skill_code,
      title: row.title,
      questionCount: Number(row.question_count ?? 0),
      totalPoints: Number(row.total_points ?? 0),
    });
    sectionsByVersion.set(row.version_id, list);
  }

  const reviewByVersion = new Map(
    reviewsRes.rows.map((r) => [
      r.version_id,
      {
        reviewerType: r.reviewer_type,
        reviewerEmail: r.reviewer_email ?? r.staff_email,
        reviewStatus: r.review_status,
        feedbackNotes: r.feedback_notes,
        createdAt: new Date(r.created_at).toISOString(),
      },
    ]),
  );

  const versions: ExamVersionItem[] = versionsRes.rows.map((v) => {
    const secList = sectionsByVersion.get(v.id) ?? [];
    const lesenCount = secList
      .filter((s) => s.skillCode.toLowerCase() === 'lesen')
      .reduce((acc, s) => acc + s.questionCount, 0);
    const hoerenCount = secList
      .filter((s) => s.skillCode.toLowerCase() === 'hoeren')
      .reduce((acc, s) => acc + s.questionCount, 0);
    const totalQuestions = secList.reduce((acc, s) => acc + s.questionCount, 0);
    const totalPoints = Math.round(secList.reduce((acc, s) => acc + s.totalPoints, 0) * 100) / 100;

    return {
      id: v.id,
      examId: v.exam_id,
      versionNumber: v.version_number,
      status: v.status,
      contentHash: v.content_hash,
      publishedAt: v.published_at ? new Date(v.published_at).toISOString() : null,
      createdAt: new Date(v.created_at).toISOString(),
      sectionCount: secList.length,
      lesenCount,
      hoerenCount,
      totalQuestions,
      totalPoints,
      totalAttempts: Number(v.total_attempts ?? 0),
      inProgressAttempts: Number(v.in_progress_attempts ?? 0),
      latestReview: reviewByVersion.get(v.id) ?? null,
      sections: secList,
    };
  });

  return {
    exam: {
      id: examRow.id,
      code: examRow.code,
      slug: examRow.slug,
      title: examRow.title,
      providerFormat: examRow.provider_format,
      cefrLevel: examRow.cefr_level,
      durationMinutes: examRow.duration_minutes,
      passingPercentage: Number(examRow.passing_percentage),
      isActive: examRow.is_active,
      linkedDraftId: examRow.linked_draft_id,
    },
    versions,
    auditLogs: auditRes.rows.map((r) => ({
      id: r.id,
      actorEmail: r.actor_email,
      actorRole: r.actor_role,
      action: r.action,
      targetType: r.target_type,
      targetId: r.target_id,
      metadata: r.metadata ?? {},
      createdAt: new Date(r.created_at).toISOString(),
    })),
  };
}

/**
 * Safe Clone-to-New-Version rollback (AC-M03-04 / E2E-07):
 * Sao chép nguyên vẹn dữ liệu phiên bản nguồn (vK) sang phiên bản mới (vN+1) và gắn 'published',
 * tuyệt đối không sửa hoặc xóa các phiên bản cũ đang phục vụ exam_attempts của học viên.
 */
export async function rollbackExamVersion(
  examId: string,
  targetVersionId: string,
  actor: AdminUser,
  reason?: string,
): Promise<RollbackExamVersionResult> {
  if (normalizeAdminRole(actor.role) !== 'admin') {
    throw new CmsDraftError(
      403,
      'FORBIDDEN',
      'Chỉ Quản trị viên hệ thống mới có quyền rollback phiên bản đề thi.',
    );
  }

  const client = await getAdminPool().connect();
  try {
    await client.query('BEGIN');

    const examRes = await client.query<{ id: string; code: string; slug: string; title: string }>(
      `SELECT id, code, slug, title FROM exams WHERE id = $1 FOR UPDATE`,
      [examId],
    );
    const exam = examRes.rows[0];
    if (!exam) {
      throw new CmsDraftError(404, 'NOT_FOUND', 'Không tìm thấy đề thi để rollback.');
    }

    const sourceRes = await client.query<{
      id: string;
      exam_id: string;
      version_number: number;
      status: string;
      content_hash: string | null;
    }>(
      `SELECT id, exam_id, version_number, status, content_hash
         FROM exam_versions
        WHERE id = $1 AND exam_id = $2
        FOR UPDATE`,
      [targetVersionId, examId],
    );
    const sourceVersion = sourceRes.rows[0];
    if (!sourceVersion) {
      throw new CmsDraftError(404, 'NOT_FOUND', 'Không tìm thấy phiên bản nguồn cần khôi phục.');
    }
    if (sourceVersion.status === 'published') {
      throw new CmsDraftError(
        409,
        'VERSION_ALREADY_ACTIVE',
        `Phiên bản v${sourceVersion.version_number} hiện đang là phiên bản xuất bản chính thức.`,
      );
    }

    const archivedRes = await client.query<{ id: string; version_number: number }>(
      `UPDATE exam_versions
          SET status = 'archived'
        WHERE exam_id = $1 AND status = 'published'
        RETURNING id, version_number`,
      [examId],
    );
    const archivedVersionIds = archivedRes.rows.map((r) => r.id);

    const maxVerRes = await client.query<{ next_ver: number }>(
      `SELECT COALESCE(MAX(version_number), 0)::int + 1 AS next_ver
         FROM exam_versions
        WHERE exam_id = $1`,
      [examId],
    );
    const newVersionNumber = maxVerRes.rows[0]!.next_ver;

    const insertedVerRes = await client.query<{ id: string }>(
      `INSERT INTO exam_versions (exam_id, version_number, status, content_hash, published_at)
       VALUES ($1, $2, 'published', $3, now())
       RETURNING id`,
      [examId, newVersionNumber, sourceVersion.content_hash],
    );
    const newVersionId = insertedVerRes.rows[0]!.id;

    // 1. Clone sections (giữ mapping old_section_id -> new_section_id)
    const oldSectionsRes = await client.query<{
      id: string;
      skill_id: string;
      source_section_id: string;
      section_order: number;
      title: string;
      instructions: string | null;
      time_limit_seconds: number | null;
    }>(
      `SELECT id, skill_id, source_section_id, section_order, title, instructions, time_limit_seconds
         FROM sections
        WHERE version_id = $1
        ORDER BY section_order ASC`,
      [targetVersionId],
    );
    const sectionMap = new Map<string, string>();
    for (const sec of oldSectionsRes.rows) {
      const insertedSec = await client.query<{ id: string }>(
        `INSERT INTO sections (version_id, skill_id, source_section_id, section_order, title, instructions, time_limit_seconds)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id`,
        [
          newVersionId,
          sec.skill_id,
          sec.source_section_id,
          sec.section_order,
          sec.title,
          sec.instructions,
          sec.time_limit_seconds,
        ],
      );
      sectionMap.set(sec.id, insertedSec.rows[0]!.id);
    }

    // 2. Clone stimuli (giữ mapping old_stimulus_id -> new_stimulus_id và tái sử dụng asset_id)
    const oldStimuliRes = await client.query<{
      id: string;
      section_id: string;
      dialogue_transcript: unknown;
      part_number: number;
      stimulus_type: string;
      title: string | null;
      content_text: string | null;
      asset_id: string | null;
      metadata: Record<string, unknown>;
    }>(
      `SELECT st.id, st.section_id, st.dialogue_transcript, st.part_number, st.stimulus_type,
              st.title, st.content_text, st.asset_id, st.metadata
         FROM stimuli st
         JOIN sections sc ON sc.id = st.section_id
        WHERE sc.version_id = $1
        ORDER BY sc.section_order ASC, st.part_number ASC`,
      [targetVersionId],
    );
    const stimulusMap = new Map<string, string>();
    for (const stim of oldStimuliRes.rows) {
      const nextSectionId = sectionMap.get(stim.section_id);
      if (!nextSectionId) continue;
      const insertedStim = await client.query<{ id: string }>(
        `INSERT INTO stimuli (
           section_id, dialogue_transcript, part_number, stimulus_type, title, content_text, asset_id, metadata
         ) VALUES ($1, $2::jsonb, $3, $4, $5, $6, $7, $8::jsonb)
         RETURNING id`,
        [
          nextSectionId,
          stim.dialogue_transcript ? JSON.stringify(stim.dialogue_transcript) : null,
          stim.part_number,
          stim.stimulus_type,
          stim.title,
          stim.content_text,
          stim.asset_id,
          JSON.stringify(stim.metadata ?? {}),
        ],
      );
      stimulusMap.set(stim.id, insertedStim.rows[0]!.id);
    }

    // 3. Clone questions, options, answer_keys, explanations
    const oldQuestionsRes = await client.query<{
      id: string;
      section_id: string;
      source_question_id: string;
      stimulus_id: string | null;
      type_id: string;
      question_order: number;
      part_number: number;
      prompt_text: string;
      points: string | number;
      metadata: Record<string, unknown>;
    }>(
      `SELECT id, section_id, source_question_id, stimulus_id, type_id,
              question_order, part_number, prompt_text, points, metadata
         FROM questions
        WHERE version_id = $1
        ORDER BY question_order ASC`,
      [targetVersionId],
    );

    let clonedQuestionCount = 0;
    for (const q of oldQuestionsRes.rows) {
      const nextSectionId = sectionMap.get(q.section_id);
      if (!nextSectionId) continue;
      const nextStimulusId = q.stimulus_id ? (stimulusMap.get(q.stimulus_id) ?? null) : null;

      const insertedQ = await client.query<{ id: string }>(
        `INSERT INTO questions (
           version_id, section_id, source_question_id, stimulus_id, type_id,
           question_order, part_number, prompt_text, points, metadata
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)
         RETURNING id`,
        [
          newVersionId,
          nextSectionId,
          q.source_question_id,
          nextStimulusId,
          q.type_id,
          q.question_order,
          q.part_number,
          q.prompt_text,
          q.points,
          JSON.stringify(q.metadata ?? {}),
        ],
      );
      const nextQuestionId = insertedQ.rows[0]!.id;
      clonedQuestionCount += 1;

      await client.query(
        `INSERT INTO question_options (question_id, option_label, content_text, option_order)
         SELECT $1, option_label, content_text, option_order
           FROM question_options
          WHERE question_id = $2`,
        [nextQuestionId, q.id],
      );

      await client.query(
        `INSERT INTO answer_keys (
           question_id, correct_option_label, accepted_answers, normalize_rule,
           scoring_notes, citation, trap_explanation_vi, tags
         )
         SELECT $1, correct_option_label, accepted_answers, normalize_rule,
                scoring_notes, citation, trap_explanation_vi, tags
           FROM answer_keys
          WHERE question_id = $2`,
        [nextQuestionId, q.id],
      );

      await client.query(
        `INSERT INTO explanations (
           question_id, explanation_text, translation_text, vocabulary_notes,
           learning_metadata, is_public_preview
         )
         SELECT $1, explanation_text, translation_text, vocabulary_notes,
                learning_metadata, is_public_preview
           FROM explanations
          WHERE question_id = $2`,
        [nextQuestionId, q.id],
      );
    }

    await client.query(
      `UPDATE admin_exam_drafts
          SET published_version_id = $1,
              workflow_status = 'published',
              published_at = now(),
              updated_by = $2,
              updated_at = now()
        WHERE published_exam_id = $3`,
      [newVersionId, actor.email, examId],
    );

    const cleanReason = reason?.trim() || `Khôi phục nội dung từ phiên bản v${sourceVersion.version_number} thành v${newVersionNumber}.`;

    await client.query(
      `SELECT record_draft_content_review($1::uuid, $2::uuid, 'teacher', $3::varchar, $4::uuid, 'approved', $5::text)`,
      [null, newVersionId, actor.email, actor.staffId ?? null, cleanReason],
    );

    await client.query(
      `INSERT INTO admin_audit_logs (actor_email, actor_role, action, target_type, target_id, metadata)
       VALUES ($1, $2, 'ROLLBACK_EXAM_VERSION', 'exams', $3, $4::jsonb)`,
      [
        actor.email,
        actor.role,
        examId,
        JSON.stringify({
          examId,
          examSlug: exam.slug,
          sourceVersionId: targetVersionId,
          sourceVersionNumber: sourceVersion.version_number,
          archivedVersionIds,
          newVersionId,
          newVersionNumber,
          clonedQuestionCount,
          reason: cleanReason,
        }),
      ],
    );

    await client.query('COMMIT');
    return {
      examId,
      examSlug: exam.slug,
      sourceVersionId: targetVersionId,
      sourceVersionNumber: sourceVersion.version_number,
      archivedVersionIds,
      newVersionId,
      newVersionNumber,
      clonedQuestionCount,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function unpublishExamVersion(
  examId: string,
  actor: AdminUser,
  reason: string,
): Promise<UnpublishExamVersionResult> {
  if (normalizeAdminRole(actor.role) !== 'admin') {
    throw new CmsDraftError(
      403,
      'FORBIDDEN',
      'Chỉ Quản trị viên hệ thống mới có quyền gỡ xuất bản đề thi.',
    );
  }
  const cleanReason = reason.trim();
  if (!cleanReason) {
    throw new CmsDraftError(400, 'VALIDATION_FAILED', 'Vui lòng nhập lý do gỡ xuất bản đề thi.');
  }

  const client = await getAdminPool().connect();
  try {
    await client.query('BEGIN');

    const examRes = await client.query<{ id: string; slug: string }>(
      `SELECT id, slug FROM exams WHERE id = $1 FOR UPDATE`,
      [examId],
    );
    const exam = examRes.rows[0];
    if (!exam) {
      throw new CmsDraftError(404, 'NOT_FOUND', 'Không tìm thấy đề thi trên Neon DB.');
    }

    const archivedRes = await client.query<{ id: string; version_number: number }>(
      `UPDATE exam_versions
          SET status = 'archived'
        WHERE exam_id = $1 AND status = 'published'
        RETURNING id, version_number`,
      [examId],
    );
    if (archivedRes.rows.length === 0) {
      throw new CmsDraftError(
        409,
        'NO_ACTIVE_VERSION',
        'Đề thi hiện không có phiên bản nào đang xuất bản.',
      );
    }

    await client.query(
      `UPDATE admin_exam_drafts
          SET workflow_status = 'teacher_approved',
              published_at = NULL,
              updated_by = $2,
              updated_at = now()
        WHERE published_exam_id = $1 AND workflow_status = 'published'`,
      [examId, actor.email],
    );

    const archivedVersionIds = archivedRes.rows.map((r) => r.id);
    const archivedVersionNumbers = archivedRes.rows.map((r) => r.version_number);

    await client.query(
      `INSERT INTO admin_audit_logs (actor_email, actor_role, action, target_type, target_id, metadata)
       VALUES ($1, $2, 'UNPUBLISH_EXAM_VERSION', 'exams', $3, $4::jsonb)`,
      [
        actor.email,
        actor.role,
        examId,
        JSON.stringify({
          examId,
          examSlug: exam.slug,
          archivedVersionIds,
          archivedVersionNumbers,
          reason: cleanReason,
        }),
      ],
    );

    await client.query('COMMIT');
    return {
      examId,
      examSlug: exam.slug,
      archivedVersionIds,
      archivedVersionNumbers,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function recordAdminExamVersionAuditSummary(limit = 20): Promise<AdminAuditRecord[]> {
  const res = await getAdminPool().query<{
    id: string;
    actor_email: string;
    actor_role: string;
    action: AdminAuditRecord['action'];
    target_type: string;
    target_id: string;
    metadata: Record<string, unknown>;
    created_at: Date | string;
  }>(
    `SELECT id, actor_email, actor_role, action, target_type, target_id, metadata, created_at
       FROM admin_audit_logs
      WHERE action IN (
        'CREATE_EXAM_DRAFT',
        'UPDATE_EXAM_DRAFT',
        'AI_CHECK_EXAM_DRAFT',
        'APPROVE_EXAM_DRAFT',
        'REJECT_EXAM_DRAFT',
        'PUBLISH_EXAM_DRAFT',
        'ROLLBACK_EXAM_VERSION',
        'UNPUBLISH_EXAM_VERSION'
      )
      ORDER BY created_at DESC
      LIMIT $1`,
    [limit],
  );
  return res.rows.map((row) => ({
    id: row.id,
    actorEmail: row.actor_email,
    actorRole: row.actor_role,
    action: row.action,
    targetType: row.target_type,
    targetId: row.target_id,
    metadata: row.metadata ?? {},
    createdAt: new Date(row.created_at).toISOString(),
  }));
}
