import {
  pgTable,
  uuid,
  varchar,
  text,
  boolean,
  integer,
  numeric,
  timestamp,
  jsonb,
  bigint,
  date,
  check,
  index,
  unique,
  uniqueIndex,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

// ==============================================================================
// PHÂN HỆ 1: NỘI DUNG ĐỀ THI & BẢNG TRA CỨU (17 BẢNG)
// ==============================================================================

// 1. tracks
export const tracks = pgTable('tracks', {
  id: uuid('id').primaryKey().defaultRandom(),
  code: varchar('code', { length: 32 }).notNull().unique(),
  name: varchar('name', { length: 128 }).notNull(),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
});

// 2. exam_standards
export const examStandards = pgTable('exam_standards', {
  id: uuid('id').primaryKey().defaultRandom(),
  trackId: uuid('track_id')
    .notNull()
    .references(() => tracks.id, { onDelete: 'restrict' }),
  code: varchar('code', { length: 32 }).notNull().unique(),
  name: varchar('name', { length: 128 }).notNull(),
  isActive: boolean('is_active').notNull().default(true),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
});

// 3. levels
export const levels = pgTable('levels', {
  id: uuid('id').primaryKey().defaultRandom(),
  code: varchar('code', { length: 16 }).notNull().unique(),
  name: varchar('name', { length: 64 }).notNull(),
  rankOrder: integer('rank_order').notNull().unique(),
  isActive: boolean('is_active').notNull().default(true),
  description: text('description'),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
});

// 4. skills
export const skills = pgTable('skills', {
  id: uuid('id').primaryKey().defaultRandom(),
  code: varchar('code', { length: 32 }).notNull().unique(),
  name: varchar('name', { length: 64 }).notNull(),
  displayOrder: integer('display_order').notNull().default(10),
  isActive: boolean('is_active').notNull().default(true),
  description: text('description'),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
});

// 5. question_types
export const questionTypes = pgTable('question_types', {
  id: uuid('id').primaryKey().defaultRandom(),
  code: varchar('code', { length: 32 }).notNull().unique(),
  name: varchar('name', { length: 64 }).notNull(),
  scoringMethod: varchar('scoring_method', { length: 32 }).notNull().default('exact_match'),
  isActive: boolean('is_active').notNull().default(true),
  description: text('description'),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
});

// 50. learning_topics
export const learningTopics = pgTable('learning_topics', {
  id: uuid('id').primaryKey().defaultRandom(),
  code: varchar('code', { length: 64 }).notNull().unique(),
  slug: varchar('slug', { length: 96 }).notNull().unique(),
  name: varchar('name', { length: 128 }).notNull(),
  description: text('description'),
  displayOrder: integer('display_order').notNull().default(10),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
});

// 51. exam_topic_tags
export const examTopicTags = pgTable(
  'exam_topic_tags',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    topicId: uuid('topic_id')
      .notNull()
      .references(() => learningTopics.id, { onDelete: 'restrict' }),
    examId: uuid('exam_id')
      .notNull()
      .references(() => exams.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    unique('uq_exam_topic_tags_topic_exam').on(table.topicId, table.examId),
    index('idx_exam_topic_tags_exam').on(table.examId),
    index('idx_exam_topic_tags_topic').on(table.topicId),
  ],
);

// 6. learning_goals
export const learningGoals = pgTable('learning_goals', {
  id: uuid('id').primaryKey().defaultRandom(),
  code: varchar('code', { length: 32 }).notNull().unique(),
  name: varchar('name', { length: 128 }).notNull(),
  isActive: boolean('is_active').notNull().default(true),
});

// 7. persona_types
export const personaTypes = pgTable('persona_types', {
  id: uuid('id').primaryKey().defaultRandom(),
  code: varchar('code', { length: 32 }).notNull().unique(),
  name: varchar('name', { length: 128 }).notNull(),
  isActive: boolean('is_active').notNull().default(true),
});

// 8. exams
export const exams = pgTable('exams', {
  id: uuid('id').primaryKey().defaultRandom(),
  standardId: uuid('standard_id')
    .notNull()
    .references(() => examStandards.id, { onDelete: 'restrict' }),
  levelId: uuid('level_id')
    .notNull()
    .references(() => levels.id, { onDelete: 'restrict' }),
  code: varchar('code', { length: 64 }).notNull().unique(),
  slug: varchar('slug', { length: 128 }).notNull().unique(),
  providerFormat: varchar('provider_format', { length: 128 }).notNull(),
  title: varchar('title', { length: 255 }).notNull(),
  description: text('description'),
  timeLimitSeconds: integer('time_limit_seconds').notNull().default(3900),
  passingPercentage: numeric('passing_percentage', { precision: 5, scale: 2 }).notNull().default('60.00'),
  benchmarkScaleConfig: jsonb('benchmark_scale_config').notNull(),
  audioPauseAllowed: boolean('audio_pause_allowed').notNull().default(false),
  audioMaxPlays: integer('audio_max_plays').notNull().default(2),
  publicExplanationCount: integer('public_explanation_count').notNull().default(2),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
});

// 9. exam_versions
export const examVersions = pgTable(
  'exam_versions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    examId: uuid('exam_id')
      .notNull()
      .references(() => exams.id, { onDelete: 'restrict' }),
    versionNumber: integer('version_number').notNull(),
    status: varchar('status', { length: 32 }).notNull(),
    contentHash: varchar('content_hash', { length: 64 }),
    publishedAt: timestamp('published_at', { withTimezone: true, mode: 'date' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    unique('uq_exam_versions_exam_id_version_number').on(table.examId, table.versionNumber),
    uniqueIndex('uq_exam_published_version')
      .on(table.examId)
      .where(sql`${table.status} = 'published'`),
    check(
      'chk_exam_versions_status',
      sql`${table.status} IN ('draft', 'ai_checked', 'teacher_approved', 'published', 'archived')`
    ),
  ]
);

// 40. staff_users (được định nghĩa sớm để content_reviews và audit_logs tham chiếu)
export const staffUsers = pgTable(
  'staff_users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    email: varchar('email', { length: 255 }).notNull().unique(),
    fullName: varchar('full_name', { length: 128 }).notNull(),
    role: varchar('role', { length: 32 }).notNull(),
    isActive: boolean('is_active').notNull().default(true),
    passwordHash: text('password_hash'),
    tokenVersion: integer('token_version').notNull().default(1),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true, mode: 'date' }),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    check(
      'chk_staff_users_role',
      sql`${table.role} IN ('admin', 'teacher', 'advisor', 'dpo', 'auditor')`
    ),
    check(
      'chk_staff_users_token_version',
      sql`${table.tokenVersion} >= 1`
    ),
  ]
);

// 49. staff_sessions
export const staffSessions = pgTable(
  'staff_sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    staffUserId: uuid('staff_user_id')
      .notNull()
      .references(() => staffUsers.id, { onDelete: 'cascade' }),
    tokenVersion: integer('token_version').notNull(),
    userAgent: text('user_agent'),
    ipHash: varchar('ip_hash', { length: 64 }),
    expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'date' }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true, mode: 'date' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_staff_sessions_user_active').on(table.staffUserId, table.revokedAt, table.expiresAt),
  ]
);

// 10. content_reviews
export const contentReviews = pgTable(
  'content_reviews',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    versionId: uuid('version_id').references(() => examVersions.id, { onDelete: 'restrict' }),
    draftId: uuid('draft_id').references((): AnyPgColumn => adminExamDrafts.id, { onDelete: 'cascade' }),
    reviewerType: varchar('reviewer_type', { length: 16 }).notNull(),
    reviewerId: uuid('reviewer_id').references(() => staffUsers.id, { onDelete: 'restrict' }),
    reviewerEmail: varchar('reviewer_email', { length: 160 }),
    reviewStatus: varchar('review_status', { length: 32 }).notNull(),
    feedbackNotes: text('feedback_notes'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    check(
      'chk_content_reviews_reviewer_type',
      sql`${table.reviewerType} IN ('ai', 'teacher')`
    ),
    check(
      'chk_content_reviews_review_status',
      sql`${table.reviewStatus} IN ('approved', 'rejected', 'needs_revision')`
    ),
    check(
      'chk_content_reviews_target',
      sql`${table.versionId} IS NOT NULL OR ${table.draftId} IS NOT NULL`
    ),
    check(
      'chk_content_reviews_teacher',
      sql`(${table.reviewerType} = 'teacher' AND (${table.reviewerId} IS NOT NULL OR ${table.reviewerEmail} IS NOT NULL)) OR (${table.reviewerType} = 'ai')`
    ),
    index('idx_content_reviews_draft_created').on(table.draftId, table.createdAt),
    index('idx_content_reviews_version_created').on(table.versionId, table.createdAt),
  ]
);

// 11. sections
export const sections = pgTable('sections', {
  id: uuid('id').primaryKey().defaultRandom(),
  versionId: uuid('version_id')
    .notNull()
    .references(() => examVersions.id, { onDelete: 'restrict' }),
  skillId: uuid('skill_id')
    .notNull()
    .references(() => skills.id, { onDelete: 'restrict' }),
  sourceSectionId: varchar('source_section_id', { length: 128 }).notNull(),
  sectionOrder: integer('section_order').notNull(),
  title: text('title').notNull(),
  instructions: text('instructions'),
  timeLimitSeconds: integer('time_limit_seconds'),
}, (table) => [
  unique('uq_sections_version_source_id').on(table.versionId, table.sourceSectionId),
  unique('uq_sections_version_order').on(table.versionId, table.sectionOrder),
]);

// 12. assets
export const assets = pgTable(
  'assets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    assetType: varchar('asset_type', { length: 16 }).notNull(),
    storagePath: text('storage_path').notNull(),
    fileSizeBytes: bigint('file_size_bytes', { mode: 'number' }),
    durationSeconds: integer('duration_seconds'),
    mimeType: varchar('mime_type', { length: 64 }),
    uploadStatus: varchar('upload_status', { length: 24 }).notNull().default('verified'),
    sha256Checksum: varchar('sha256_checksum', { length: 128 }),
    uploadedBy: varchar('uploaded_by', { length: 160 }),
    originalFilename: varchar('original_filename', { length: 255 }),
    verifiedAt: timestamp('verified_at', { withTimezone: true, mode: 'date' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    check(
      'chk_assets_asset_type',
      sql`${table.assetType} IN ('audio_mp3', 'image_png', 'image_webp', 'image_jpg', 'document_pdf')`
    ),
    check(
      'chk_assets_upload_status',
      sql`${table.uploadStatus} IN ('pending', 'verified', 'missing', 'failed')`
    ),
    unique('assets_storage_path_unique').on(table.storagePath),
    index('idx_assets_type_status').on(table.assetType, table.uploadStatus, table.createdAt),
  ]
);

// 13. stimuli
export const stimuli = pgTable(
  'stimuli',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sectionId: uuid('section_id')
      .notNull()
      .references(() => sections.id, { onDelete: 'restrict' }),
    dialogueTranscript: jsonb('dialogue_transcript'),
    partNumber: integer('part_number').notNull().default(1),
    stimulusType: varchar('stimulus_type', { length: 16 }).notNull(),
    title: text('title'),
    contentText: text('content_text'),
    assetId: uuid('asset_id').references(() => assets.id, { onDelete: 'restrict' }),
    metadata: jsonb('metadata').notNull().default({}),
  },
  (table) => [
    check(
      'chk_stimuli_stimulus_type',
      sql`${table.stimulusType} IN ('text', 'audio', 'image')`
    ),
    check(
      'chk_stimulus_audio_asset',
      sql`(${table.stimulusType} = 'audio' AND ${table.assetId} IS NOT NULL) OR (${table.stimulusType} != 'audio')`
    ),
    unique('uq_stimuli_section_part').on(table.sectionId, table.partNumber),
  ]
);

// 14. questions
export const questions = pgTable(
  'questions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    versionId: uuid('version_id')
      .notNull()
      .references(() => examVersions.id, { onDelete: 'restrict' }),
    sectionId: uuid('section_id')
      .notNull()
      .references(() => sections.id, { onDelete: 'restrict' }),
    sourceQuestionId: varchar('source_question_id', { length: 128 }).notNull(),
    stimulusId: uuid('stimulus_id').references(() => stimuli.id, { onDelete: 'restrict' }),
    typeId: uuid('type_id')
      .notNull()
      .references(() => questionTypes.id, { onDelete: 'restrict' }),
    questionOrder: integer('question_order').notNull(),
    partNumber: integer('part_number').notNull().default(1),
    promptText: text('prompt_text').notNull(),
    points: numeric('points', { precision: 8, scale: 2 }).notNull().default('1.00'),
    metadata: jsonb('metadata').notNull().default({}),
  },
  (table) => [
    unique('uq_questions_version_section_order').on(table.versionId, table.sectionId, table.questionOrder),
    unique('uq_questions_version_source_id').on(table.versionId, table.sourceQuestionId),
  ]
);

// 15. question_options
export const questionOptions = pgTable(
  'question_options',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    questionId: uuid('question_id')
      .notNull()
      .references(() => questions.id, { onDelete: 'restrict' }),
    optionLabel: text('option_label').notNull(),
    contentText: text('content_text').notNull(),
    optionOrder: integer('option_order').notNull(),
  },
  (table) => [
    unique('uq_question_options_question_id_option_label').on(table.questionId, table.optionLabel),
  ]
);

// 16. answer_keys
export const answerKeys = pgTable('answer_keys', {
  id: uuid('id').primaryKey().defaultRandom(),
  questionId: uuid('question_id')
    .notNull()
    .unique()
    .references(() => questions.id, { onDelete: 'restrict' }),
  correctOptionLabel: text('correct_option_label').notNull(),
  acceptedAnswers: jsonb('accepted_answers').$type<string[]>().notNull().default([]),
  normalizeRule: jsonb('normalize_rule').$type<Record<string, unknown>>().notNull().default({}),
  scoringNotes: text('scoring_notes'),
  citation: text('citation').notNull(),
  trapExplanationVi: text('trap_explanation_vi').notNull(),
  tags: jsonb('tags').notNull().default([]),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
});

// 17. explanations
export const explanations = pgTable('explanations', {
  id: uuid('id').primaryKey().defaultRandom(),
  questionId: uuid('question_id')
    .notNull()
    .unique()
    .references(() => questions.id, { onDelete: 'restrict' }),
  explanationText: text('explanation_text').notNull(),
  translationText: text('translation_text'),
  vocabularyNotes: jsonb('vocabulary_notes'),
  learningMetadata: jsonb('learning_metadata'),
  isPublicPreview: boolean('is_public_preview').notNull().default(false),
});

// ==============================================================================
// PHÂN HỆ 2: LÀM BÀI & CHẤM ĐIỂM (10 BẢNG)
// ==============================================================================

// 18. visitors
export const visitors = pgTable(
  'visitors',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    visitorTokenHash: varchar('visitor_token_hash', { length: 64 }).notNull().unique(),
    userAgent: text('user_agent'),
    ipHash: varchar('ip_hash', { length: 64 }),
    firstUtmSource: varchar('first_utm_source', { length: 128 }),
    firstUtmMedium: varchar('first_utm_medium', { length: 128 }),
    firstUtmCampaign: varchar('first_utm_campaign', { length: 128 }),
    firstUtmContent: varchar('first_utm_content', { length: 128 }),
    firstLandingPage: varchar('first_landing_page', { length: 255 }),
    lastUtmSource: varchar('last_utm_source', { length: 128 }),
    lastUtmMedium: varchar('last_utm_medium', { length: 128 }),
    lastUtmCampaign: varchar('last_utm_campaign', { length: 128 }),
    triggerContentSlug: varchar('trigger_content_slug', { length: 128 }),
    channelGroup: varchar('channel_group', { length: 32 }).notNull().default('direct'),
    deviceType: varchar('device_type', { length: 16 }),
    dataOrigin: varchar('data_origin', { length: 24 }).notNull().default('legacy_unclassified'),
    learnerId: uuid('learner_id').references((): AnyPgColumn => learners.id, { onDelete: 'set null' }),
    currentLevelCode: varchar('current_level_code', { length: 16 }).references(
      () => levels.code,
      { onUpdate: 'cascade', onDelete: 'set null' }
    ),
    targetLevelCode: varchar('target_level_code', { length: 16 }).references(
      () => levels.code,
      { onUpdate: 'cascade', onDelete: 'set null' }
    ),
    learningGoalCode: varchar('learning_goal_code', { length: 32 }).references(
      () => learningGoals.code,
      { onUpdate: 'cascade', onDelete: 'set null' }
    ),
    preferredExamStandardCode: varchar('preferred_exam_standard_code', { length: 32 }),
    expectedExamDate: date('expected_exam_date', { mode: 'string' }),
    goalUpdatedAt: timestamp('goal_updated_at', { withTimezone: true, mode: 'date' }),
    firstSeenAt: timestamp('first_seen_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    lastActiveAt: timestamp('last_active_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    check(
      'chk_visitors_channel_group',
      sql`${table.channelGroup} IN ('organic_seo', 'organic_geo', 'paid_ads', 'social_organic', 'referral', 'direct')`
    ),
    check(
      'chk_visitors_device_type',
      sql`${table.deviceType} IS NULL OR ${table.deviceType} IN ('mobile', 'desktop', 'tablet')`
    ),
    check(
      'chk_visitors_data_origin',
      sql`${table.dataOrigin} IN ('production', 'demo', 'test', 'legacy_unclassified')`
    ),
    index('idx_visitors_origin_channel_first_seen').on(
      table.dataOrigin,
      table.channelGroup,
      table.firstSeenAt
    ),
    index('idx_visitors_first_utm_campaign')
      .on(table.firstUtmCampaign, table.dataOrigin)
      .where(sql`${table.firstUtmCampaign} IS NOT NULL`),
    check(
      'chk_visitors_preferred_exam_standard',
      sql`${table.preferredExamStandardCode} IS NULL OR ${table.preferredExamStandardCode} IN ('oesd', 'goethe', 'telc')`
    ),
    check(
      'chk_visitors_expected_exam_date',
      sql`${table.expectedExamDate} IS NULL OR (${table.expectedExamDate} >= DATE '2020-01-01' AND ${table.expectedExamDate} <= DATE '2040-12-31')`
    ),
    index('idx_visitors_learner_id')
      .on(table.learnerId)
      .where(sql`${table.learnerId} IS NOT NULL`),
  ]
);

// 28. learners (định nghĩa sớm để exam_attempts tham chiếu)
export const learners = pgTable(
  'learners',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    fullName: varchar('full_name', { length: 128 }).notNull(),
    phoneHash: varchar('phone_hash', { length: 64 }).notNull().unique(),
    phoneEncrypted: text('phone_encrypted').notNull(),
    email: varchar('email', { length: 255 }),
    ageGroup: varchar('age_group', { length: 32 }).notNull(),
    isUnder18: boolean('is_under_18').notNull().default(false),
    phoneVerifiedAt: timestamp('phone_verified_at', { withTimezone: true, mode: 'date' }),
    learningGoalCode: varchar('learning_goal_code', { length: 32 }).references(
      () => learningGoals.code,
      { onUpdate: 'cascade', onDelete: 'set null' }
    ),
    targetLevelCode: varchar('target_level_code', { length: 16 }).references(
      () => levels.code,
      { onUpdate: 'cascade', onDelete: 'set null' }
    ),
    currentLevelCode: varchar('current_level_code', { length: 16 }).references(
      () => levels.code,
      { onUpdate: 'cascade', onDelete: 'set null' }
    ),
    preferredExamStandardCode: varchar('preferred_exam_standard_code', { length: 32 }),
    expectedExamDate: date('expected_exam_date', { mode: 'string' }),
    academicNotes: text('academic_notes'),
    goalUpdatedAt: timestamp('goal_updated_at', { withTimezone: true, mode: 'date' }),
    goalUpdatedBy: varchar('goal_updated_by', { length: 160 }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    anonymizedAt: timestamp('anonymized_at', { withTimezone: true, mode: 'date' }),
  },
  (table) => [
    check(
      'chk_learners_age_group',
      sql`${table.ageGroup} IN ('student_under18', 'university', 'worker', 'parent')`
    ),
    check(
      'chk_learner_under18_age',
      sql`(${table.isUnder18} = true AND ${table.ageGroup} = 'student_under18') OR (${table.isUnder18} = false AND ${table.ageGroup} != 'student_under18')`
    ),
    check(
      'chk_learners_preferred_exam_standard',
      sql`${table.preferredExamStandardCode} IS NULL OR ${table.preferredExamStandardCode} IN ('oesd', 'goethe', 'telc')`
    ),
    check(
      'chk_learners_expected_exam_date',
      sql`${table.expectedExamDate} IS NULL OR (${table.expectedExamDate} >= DATE '2020-01-01' AND ${table.expectedExamDate} <= DATE '2040-12-31')`
    ),
  ]
);

// 19. exam_attempts
export const examAttempts = pgTable(
  'exam_attempts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    versionId: uuid('version_id')
      .notNull()
      .references(() => examVersions.id, { onDelete: 'restrict' }),
    visitorId: uuid('visitor_id')
      .notNull()
      .references(() => visitors.id, { onDelete: 'restrict' }),
    learnerId: uuid('learner_id').references(() => learners.id, { onDelete: 'restrict' }),
    mode: varchar('mode', { length: 16 }).notNull().default('exam'),
    sectionFilter: varchar('section_filter', { length: 16 }).notNull().default('all'),
    status: varchar('status', { length: 32 }).notNull().default('in_progress'),
    startedAt: timestamp('started_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'date' }).notNull(),
    submittedAt: timestamp('submitted_at', { withTimezone: true, mode: 'date' }),
    submissionType: varchar('submission_type', { length: 16 }),
  },
  (table) => [
    check('chk_exam_attempts_mode', sql`${table.mode} IN ('exam', 'practice')`),
    check('chk_exam_attempts_section_filter', sql`${table.sectionFilter} IN ('all', 'lesen', 'hoeren')`),
    check('chk_exam_attempts_status', sql`${table.status} IN ('in_progress', 'submitted', 'graded')`),
    check(
      'chk_exam_attempts_submission_type',
      sql`${table.submissionType} IS NULL OR ${table.submissionType} IN ('manual', 'timeout')`
    ),
  ]
);

// 20. attempt_section_timers
export const attemptSectionTimers = pgTable(
  'attempt_section_timers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    attemptId: uuid('attempt_id')
      .notNull()
      .references(() => examAttempts.id, { onDelete: 'restrict' }),
    sectionId: uuid('section_id')
      .notNull()
      .references(() => sections.id, { onDelete: 'restrict' }),
    durationSeconds: integer('duration_seconds').notNull(),
    startedAt: timestamp('started_at', { withTimezone: true, mode: 'date' }),
    expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'date' }),
    status: varchar('status', { length: 16 }).notNull().default('not_started'),
  },
  (table) => [
    unique('uq_attempt_section_timers_attempt_section').on(table.attemptId, table.sectionId),
    check(
      'chk_attempt_section_timers_status',
      sql`${table.status} IN ('not_started', 'in_progress', 'completed', 'expired')`
    ),
  ]
);

// 21. attempt_answers
export const attemptAnswers = pgTable(
  'attempt_answers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    attemptId: uuid('attempt_id')
      .notNull()
      .references(() => examAttempts.id, { onDelete: 'restrict' }),
    questionId: uuid('question_id')
      .notNull()
      .references(() => questions.id, { onDelete: 'restrict' }),
    selectedOptionLabel: text('selected_option_label'),
    isFlagged: boolean('is_flagged').notNull().default(false),
    revision: integer('revision').notNull().default(1),
    answeredAt: timestamp('answered_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    unique('uq_attempt_answers_attempt_question').on(table.attemptId, table.questionId),
  ]
);

// 22. attempt_audio_plays
export const attemptAudioPlays = pgTable(
  'attempt_audio_plays',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    attemptId: uuid('attempt_id')
      .notNull()
      .references(() => examAttempts.id, { onDelete: 'restrict' }),
    stimulusId: uuid('stimulus_id')
      .notNull()
      .references(() => stimuli.id, { onDelete: 'restrict' }),
    playCount: integer('play_count').notNull().default(0),
    currentSessionTokenHash: varchar('current_session_token_hash', { length: 64 }),
    expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'date' }),
  },
  (table) => [
    unique('uq_attempt_audio_plays_attempt_stimulus').on(table.attemptId, table.stimulusId),
  ]
);

// 23. attempt_entitlements
export const attemptEntitlements = pgTable('attempt_entitlements', {
  id: uuid('id').primaryKey().defaultRandom(),
  attemptId: uuid('attempt_id')
    .notNull()
    .unique()
    .references(() => examAttempts.id, { onDelete: 'restrict' }),
  fullSolutionUnlocked: boolean('full_solution_unlocked').notNull().default(false),
  unlockedAt: timestamp('unlocked_at', { withTimezone: true, mode: 'date' }),
});

// 24. results
export const results = pgTable(
  'results',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    attemptId: uuid('attempt_id')
      .notNull()
      .unique()
      .references(() => examAttempts.id, { onDelete: 'restrict' }),
    totalScore: numeric('total_score', { precision: 8, scale: 2 }).notNull(),
    maxPossibleScore: numeric('max_possible_score', { precision: 8, scale: 2 }).notNull().default('30.00'),
    percentage: numeric('percentage', { precision: 5, scale: 2 }).notNull(),
    passingPercentageSnapshot: numeric('passing_percentage_snapshot', { precision: 5, scale: 2 })
      .notNull()
      .default('60.00'),
    cefrEstimateCode: varchar('cefr_estimate_code', { length: 16 }).notNull(),
    benchmarkStatusCode: varchar('benchmark_status_code', { length: 32 }).notNull(),
    gradedAt: timestamp('graded_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    check(
      'chk_results_benchmark_status',
      sql`${table.benchmarkStatusCode} IN ('pass', 'near_pass', 'not_pass')`
    ),
  ]
);

// 25. result_section_scores
export const resultSectionScores = pgTable(
  'result_section_scores',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    resultId: uuid('result_id')
      .notNull()
      .references(() => results.id, { onDelete: 'restrict' }),
    sectionId: uuid('section_id')
      .notNull()
      .references(() => sections.id, { onDelete: 'restrict' }),
    score: numeric('score', { precision: 8, scale: 2 }).notNull(),
    maxScore: numeric('max_score', { precision: 8, scale: 2 }).notNull(),
    cefrCode: varchar('cefr_code', { length: 16 }).notNull(),
  },
  (table) => [
    unique('uq_result_section_scores_result_section').on(table.resultId, table.sectionId),
  ]
);

// 26. result_item_scores
export const resultItemScores = pgTable(
  'result_item_scores',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    resultId: uuid('result_id')
      .notNull()
      .references(() => results.id, { onDelete: 'restrict' }),
    questionId: uuid('question_id')
      .notNull()
      .references(() => questions.id, { onDelete: 'restrict' }),
    isCorrect: boolean('is_correct').notNull(),
    earnedPoints: numeric('earned_points', { precision: 8, scale: 2 }).notNull(),
  },
  (table) => [
    unique('uq_result_item_scores_result_question').on(table.resultId, table.questionId),
  ]
);

// 27. learning_events
export const learningEvents = pgTable(
  'learning_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    attemptId: uuid('attempt_id').references(() => examAttempts.id, { onDelete: 'restrict' }),
    visitorId: uuid('visitor_id').references(() => visitors.id, { onDelete: 'restrict' }),
    eventId: varchar('event_id', { length: 64 }),
    eventName: varchar('event_name', { length: 64 }).notNull(),
    eventPayload: jsonb('event_payload').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    unique('uq_learning_events_event_id').on(table.eventId),
  ]
);

// ==============================================================================
// PHÂN HỆ 3: NGƯỜI HỌC, PHỤ HUYNH, XÁC THỰC & ĐỒNG Ý (6 BẢNG)
// ==============================================================================

// 29. guardians
export const guardians = pgTable(
  'guardians',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    learnerId: uuid('learner_id')
      .notNull()
      .unique()
      .references(() => learners.id, { onDelete: 'restrict' }),
    phoneHash: varchar('phone_hash', { length: 64 }).notNull(),
    phoneEncrypted: text('phone_encrypted').notNull(),
    relationship: varchar('relationship', { length: 32 }).notNull().default('parent'),
    verificationStatus: varchar('verification_status', { length: 32 }).notNull().default('pending'),
    zaloTrackingId: varchar('zalo_tracking_id', { length: 128 }),
    requestedAt: timestamp('requested_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    verifiedAt: timestamp('verified_at', { withTimezone: true, mode: 'date' }),
  },
  (table) => [
    check(
      'chk_guardians_relationship',
      sql`${table.relationship} IN ('father', 'mother', 'legal_guardian', 'parent')`
    ),
    check(
      'chk_guardians_verification_status',
      sql`${table.verificationStatus} IN ('pending', 'approved', 'rejected', 'expired')`
    ),
  ]
);

// 30. otp_challenges
export const otpChallenges = pgTable(
  'otp_challenges',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    attemptId: uuid('attempt_id')
      .notNull()
      .references(() => examAttempts.id, { onDelete: 'restrict' }),
    visitorId: uuid('visitor_id')
      .notNull()
      .references(() => visitors.id, { onDelete: 'restrict' }),
    phoneHash: varchar('phone_hash', { length: 64 }).notNull(),
    otpHash: varchar('otp_hash', { length: 64 }).notNull(),
    channel: varchar('channel', { length: 16 }).notNull(),
    attemptsCount: integer('attempts_count').notNull().default(0),
    status: varchar('status', { length: 16 }).notNull().default('pending'),
    expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'date' }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    check('chk_otp_challenges_channel', sql`${table.channel} IN ('sms', 'zalo_zns')`),
    check(
      'chk_otp_challenges_status',
      sql`${table.status} IN ('pending', 'verified', 'failed', 'expired')`
    ),
  ]
);

// 31. consent_purposes
export const consentPurposes = pgTable('consent_purposes', {
  id: uuid('id').primaryKey().defaultRandom(),
  code: varchar('code', { length: 32 }).notNull().unique(),
  name: varchar('name', { length: 128 }).notNull(),
  isMandatory: boolean('is_mandatory').notNull(),
  isActive: boolean('is_active').notNull().default(true),
});

// 32. consent_texts
export const consentTexts = pgTable(
  'consent_texts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    purposeId: uuid('purpose_id')
      .notNull()
      .references(() => consentPurposes.id, { onDelete: 'restrict' }),
    versionNumber: integer('version_number').notNull(),
    targetAudience: varchar('target_audience', { length: 16 }).notNull().default('learner'),
    legalContent: text('legal_content').notNull(),
    recipientEntities: text('recipient_entities').notNull(),
    publishedAt: timestamp('published_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    check(
      'chk_consent_texts_target_audience',
      sql`${table.targetAudience} IN ('learner', 'guardian')`
    ),
    unique('uq_consent_texts_purpose_ver_audience').on(
      table.purposeId,
      table.versionNumber,
      table.targetAudience
    ),
  ]
);

// 33. consents
export const consents = pgTable(
  'consents',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    learnerId: uuid('learner_id')
      .notNull()
      .references(() => learners.id, { onDelete: 'restrict' }),
    consentTextId: uuid('consent_text_id')
      .notNull()
      .references(() => consentTexts.id, { onDelete: 'restrict' }),
    givenByGuardianId: uuid('given_by_guardian_id').references(() => guardians.id, {
      onDelete: 'restrict',
    }),
    action: varchar('action', { length: 16 }).notNull(),
    captureMethod: varchar('capture_method', { length: 32 }).notNull(),
    userIpHash: varchar('user_ip_hash', { length: 64 }),
    recordedAt: timestamp('recorded_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [check('chk_consents_action', sql`${table.action} IN ('granted', 'revoked')`)]
);

// ==============================================================================
// PHÂN HỆ 4: LEAD TUYỂN SINH, CRM OUTBOX & IDEMPOTENCY KEYS (6 BẢNG)
// ==============================================================================

// 34. leads
export const leads = pgTable(
  'leads',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    learnerId: uuid('learner_id')
      .notNull()
      .unique()
      .references(() => learners.id, { onDelete: 'restrict' }),
    latestAttemptId: uuid('latest_attempt_id').references(() => examAttempts.id, {
      onDelete: 'restrict',
    }),
    learningGoalId: uuid('learning_goal_id')
      .notNull()
      .references(() => learningGoals.id, { onDelete: 'restrict' }),
    examTimeline: varchar('exam_timeline', { length: 32 }).notNull(),
    personaTypeId: uuid('persona_type_id')
      .notNull()
      .references(() => personaTypes.id, { onDelete: 'restrict' }),
    leadTemperature: varchar('lead_temperature', { length: 16 }).notNull().default('nurture'),
    lifecycleGroup: varchar('lifecycle_group', { length: 32 }).notNull().default('unclassified'),
    lifecycleTier: varchar('lifecycle_tier', { length: 16 }).notNull().default('warm'),
    expectedGraduationYear: integer('expected_graduation_year'),
    hasRelativesInGermany: boolean('has_relatives_in_germany'),
    totalAttemptsCount: integer('total_attempts_count').notNull().default(1),
    lastTemperatureCalculatedAt: timestamp('last_temperature_calculated_at', {
      withTimezone: true,
      mode: 'date',
    }),
    tierUpdatedAt: timestamp('tier_updated_at', { withTimezone: true, mode: 'date' }),
    marketingOptOutAt: timestamp('marketing_opt_out_at', { withTimezone: true, mode: 'date' }),
    firstUtmSource: varchar('first_utm_source', { length: 128 }),
    firstUtmMedium: varchar('first_utm_medium', { length: 128 }),
    firstUtmCampaign: varchar('first_utm_campaign', { length: 128 }),
    firstUtmContent: varchar('first_utm_content', { length: 128 }),
    firstLandingPage: varchar('first_landing_page', { length: 255 }),
    lastUtmSource: varchar('last_utm_source', { length: 128 }),
    lastUtmMedium: varchar('last_utm_medium', { length: 128 }),
    lastUtmCampaign: varchar('last_utm_campaign', { length: 128 }),
    triggerContentSlug: varchar('trigger_content_slug', { length: 128 }),
    channelGroup: varchar('channel_group', { length: 32 }).notNull().default('direct'),
    deviceType: varchar('device_type', { length: 16 }),
    dataOrigin: varchar('data_origin', { length: 24 }).notNull().default('legacy_unclassified'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    check(
      'chk_leads_exam_timeline',
      sql`${table.examTimeline} IN ('1m', '1_3m', '3_6m', 'gt6m', 'unknown')`
    ),
    check(
      'chk_leads_lead_temperature',
      sql`${table.leadTemperature} IN ('hot', 'warm', 'nurture')`
    ),
    check(
      'chk_leads_lifecycle_group',
      sql`${table.lifecycleGroup} IN ('seed_under18', 'ausbildung_ready', 'university_18b', 'skilled_worker_18b', 'general_referral', 'unclassified')`
    ),
    check(
      'chk_leads_lifecycle_tier',
      sql`${table.lifecycleTier} IN ('hot', 'warm', 'nurture')`
    ),
    check(
      'chk_leads_expected_graduation_year',
      sql`${table.expectedGraduationYear} IS NULL OR (${table.expectedGraduationYear} BETWEEN 1980 AND 2100)`
    ),
    index('idx_leads_lifecycle_filter').on(table.lifecycleTier, table.lifecycleGroup, table.createdAt),
    index('idx_leads_optout_created').on(table.marketingOptOutAt, table.createdAt),
    check(
      'chk_leads_channel_group',
      sql`${table.channelGroup} IN ('organic_seo', 'organic_geo', 'paid_ads', 'social_organic', 'referral', 'direct')`
    ),
    check(
      'chk_leads_device_type',
      sql`${table.deviceType} IS NULL OR ${table.deviceType} IN ('mobile', 'desktop', 'tablet')`
    ),
    check(
      'chk_leads_data_origin',
      sql`${table.dataOrigin} IN ('production', 'demo', 'test', 'legacy_unclassified')`
    ),
    index('idx_leads_origin_channel_created').on(table.dataOrigin, table.channelGroup, table.createdAt),
    index('idx_leads_campaign_trigger').on(
      table.firstUtmCampaign,
      table.lastUtmCampaign,
      table.triggerContentSlug
    ),
  ]
);

// 35. lead_signals
export const leadSignals = pgTable(
  'lead_signals',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    leadId: uuid('lead_id')
      .notNull()
      .references(() => leads.id, { onDelete: 'restrict' }),
    signalType: varchar('signal_type', { length: 64 }).notNull(),
    signalWeight: numeric('signal_weight', { precision: 4, scale: 2 }).notNull(),
    metadata: jsonb('metadata'),
    capturedAt: timestamp('captured_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    check(
      'chk_lead_signals_signal_type',
      sql`${table.signalType} IN ('registered_1on1_test', 'timeline_urgent_1m', 'timeline_1_3m', 'score_extreme_low', 'score_near_pass', 'goal_ausbildung_18b', 'full_exam_completed', 'multiple_replays', 'lifecycle_manual_update', 'consent_revoked', 'guardian_status_updated')`
    ),
    index('idx_lead_signals_lead_captured').on(table.leadId, table.capturedAt),
  ]
);

// 36. crm_outbox
export const crmOutbox = pgTable(
  'crm_outbox',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    idempotencyKey: varchar('idempotency_key', { length: 128 }).notNull().unique(),
    eventType: varchar('event_type', { length: 64 }).notNull(),
    aggregateId: uuid('aggregate_id').notNull(),
    payload: jsonb('payload').notNull(),
    status: varchar('status', { length: 16 }).notNull().default('pending'),
    lockedBy: varchar('locked_by', { length: 64 }),
    lockedUntil: timestamp('locked_until', { withTimezone: true, mode: 'date' }),
    retryCount: integer('retry_count').notNull().default(0),
    maxRetries: integer('max_retries').notNull().default(5),
    nextRetryAt: timestamp('next_retry_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    errorLog: text('error_log'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    check(
      'chk_crm_outbox_status',
      sql`${table.status} IN ('pending', 'processing', 'delivered', 'failed', 'dead_letter')`
    ),
    check(
      'chk_crm_outbox_payload_no_pii',
      sql`NOT (${table.payload} ?| ARRAY['phone', 'phone_raw', 'phone_encrypted', 'phone_decrypted', 'email', 'full_name', 'otp_code', 'password', 'parent_phone'])`
    ),
  ]
);

// 37. crm_links
export const crmLinks = pgTable('crm_links', {
  id: uuid('id').primaryKey().defaultRandom(),
  learnerId: uuid('learner_id')
    .notNull()
    .unique()
    .references(() => learners.id, { onDelete: 'restrict' }),
  oneCenterStudentId: varchar('one_center_student_id', { length: 64 }).notNull().unique(),
  crmStatus: varchar('crm_status', { length: 32 }),
  currentEnrolledLevel: varchar('current_enrolled_level', { length: 16 }),
  syncedAt: timestamp('synced_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
});

// 38. crm_inbound_events
export const crmInboundEvents = pgTable('crm_inbound_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  externalEventId: varchar('external_event_id', { length: 64 }).notNull().unique(),
  eventType: varchar('event_type', { length: 64 }).notNull(),
  payload: jsonb('payload').notNull(),
  processed: boolean('processed').notNull().default(false),
  receivedAt: timestamp('received_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
});

// 39. idempotency_keys
export const idempotencyKeys = pgTable(
  'idempotency_keys',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    idemKey: varchar('idem_key', { length: 128 }).notNull().unique(),
    requestHash: varchar('request_hash', { length: 64 }).notNull(),
    scope: varchar('scope', { length: 32 }).notNull(),
    responseStatus: integer('response_status'),
    responsePayload: jsonb('response_payload'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    check(
      'chk_idempotency_keys_scope',
      sql`${table.scope} IN ('api_request', 'crm_outbox', 'crm_inbound')`
    ),
  ]
);

// ==============================================================================
// PHÂN HỆ 5: QUẢN TRỊ & VẬN HÀNH (4 BẢNG - staffUsers đã ở trên)
// ==============================================================================

// 41. audit_logs
export const auditLogs = pgTable('audit_logs', {
  id: uuid('id').primaryKey().defaultRandom(),
  staffUserId: uuid('staff_user_id').references(() => staffUsers.id, { onDelete: 'restrict' }),
  action: varchar('action', { length: 64 }).notNull(),
  targetEntity: varchar('target_entity', { length: 64 }).notNull(),
  targetEntityId: uuid('target_entity_id').notNull(),
  ipHash: varchar('ip_hash', { length: 64 }),
  details: text('details'),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
});

// 42. data_requests
export const dataRequests = pgTable(
  'data_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    learnerId: uuid('learner_id')
      .notNull()
      .references(() => learners.id, { onDelete: 'restrict' }),
    requestType: varchar('request_type', { length: 32 }).notNull(),
    status: varchar('status', { length: 16 }).notNull().default('pending'),
    requestedAt: timestamp('requested_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    completedAt: timestamp('completed_at', { withTimezone: true, mode: 'date' }),
  },
  (table) => [
    check(
      'chk_data_requests_request_type',
      sql`${table.requestType} IN ('export_data', 'delete_data', 'revoke_consent')`
    ),
    check(
      'chk_data_requests_status',
      sql`${table.status} IN ('pending', 'processing', 'completed', 'rejected')`
    ),
  ]
);

// 43. app_settings
export const appSettings = pgTable('app_settings', {
  id: uuid('id').primaryKey().defaultRandom(),
  settingKey: varchar('setting_key', { length: 64 }).notNull().unique(),
  settingValue: jsonb('setting_value').notNull(),
  description: text('description'),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
});

// ==============================================================================
// PHÂN HỆ 6: CỔNG QUẢN TRỊ ĐỘC LẬP apps/admin & CẤU HÌNH BANNER ĐỘNG (5 BẢNG)
// ==============================================================================

// 44. site_settings
export const siteSettings = pgTable('site_settings', {
  key: varchar('key', { length: 100 }).primaryKey(),
  value: jsonb('value').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  updatedBy: varchar('updated_by', { length: 120 }),
});

// 45. admin_audit_logs
export const adminAuditLogs = pgTable(
  'admin_audit_logs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    actorEmail: varchar('actor_email', { length: 160 }).notNull(),
    actorRole: varchar('actor_role', { length: 40 }).notNull(),
    action: varchar('action', { length: 80 }).notNull(),
    targetType: varchar('target_type', { length: 60 }).notNull(),
    targetId: varchar('target_id', { length: 120 }).notNull(),
    metadata: jsonb('metadata').notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    check(
      'chk_admin_audit_logs_role',
      sql`${table.actorRole} IN ('admin', 'teacher', 'advisor', 'dpo', 'auditor', 'super_admin', 'consultant', 'system')`
    ),
    check(
      'chk_admin_audit_logs_action',
      sql`${table.action} IN ('VIEW_LEAD_PHONE', 'SYNC_LEAD_CRM', 'UPDATE_SITE_SETTING', 'ADMIN_LOGIN', 'STAFF_LOGOUT', 'CREATE_STAFF_USER', 'UPDATE_STAFF_USER', 'REVOKE_STAFF_SESSIONS', 'PRESIGN_MEDIA_UPLOAD', 'CONFIRM_MEDIA_UPLOAD', 'DELETE_MEDIA_ASSET', 'MARK_MEDIA_MISSING', 'CREATE_CATALOG_ITEM', 'UPDATE_CATALOG_ITEM', 'DELETE_CATALOG_ITEM', 'TAG_EXAM_TOPICS', 'CREATE_EXAM_DRAFT', 'UPDATE_EXAM_DRAFT', 'DELETE_EXAM_DRAFT', 'AI_CHECK_EXAM_DRAFT', 'APPROVE_EXAM_DRAFT', 'REJECT_EXAM_DRAFT', 'PUBLISH_EXAM_DRAFT', 'ROLLBACK_EXAM_VERSION', 'UNPUBLISH_EXAM_VERSION', 'CREATE_LESSON', 'UPDATE_LESSON', 'PUBLISH_LESSON', 'ARCHIVE_LESSON', 'REORDER_LESSONS', 'VIEW_STUDENT_DETAIL', 'UPDATE_LEARNER_GOAL', 'UPDATE_LEAD_LIFECYCLE', 'REVOKE_LEAD_CONSENT', 'UPDATE_GUARDIAN_STATUS', 'REVEAL_PHONE_RATE_LIMITED', 'CREATE_GIFT_CODE', 'UPDATE_GIFT_CODE', 'CREATE_MARKETING_COST', 'UPDATE_MARKETING_COST', 'DELETE_MARKETING_COST')`
    ),
  ]
);

// 46. admin_demo_leads
export const adminDemoLeads = pgTable(
  'admin_demo_leads',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    fullName: varchar('full_name', { length: 160 }).notNull(),
    email: varchar('email', { length: 160 }),
    phoneMasked: varchar('phone_masked', { length: 40 }).notNull(),
    phonePlain: varchar('phone_plain', { length: 40 }).notNull(),
    audienceType: varchar('audience_type', { length: 40 }).notNull(),
    guardianStatus: varchar('guardian_status', { length: 40 }).notNull().default('not_required'),
    targetProgram: varchar('target_program', { length: 120 }).notNull(),
    examSlug: varchar('exam_slug', { length: 120 }).notNull(),
    lesenScore: numeric('lesen_score', { precision: 5, scale: 2 }),
    hoerenScore: numeric('hoeren_score', { precision: 5, scale: 2 }),
    leadTier: varchar('lead_tier', { length: 24 }).notNull().default('warm'),
    crmSyncStatus: varchar('crm_sync_status', { length: 24 }).notNull().default('pending'),
    crmSyncedAt: timestamp('crm_synced_at', { withTimezone: true, mode: 'date' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    check(
      'chk_admin_demo_leads_audience_type',
      sql`${table.audienceType} IN ('student_under18', 'university', 'worker')`
    ),
    check(
      'chk_admin_demo_leads_guardian_status',
      sql`${table.guardianStatus} IN ('not_required', 'pending', 'approved')`
    ),
    check(
      'chk_admin_demo_leads_lead_tier',
      sql`${table.leadTier} IN ('hot', 'warm', 'nurture')`
    ),
    check(
      'chk_admin_demo_leads_crm_sync_status',
      sql`${table.crmSyncStatus} IN ('pending', 'synced')`
    ),
  ]
);

// 47. admin_exam_drafts
export const adminExamDrafts = pgTable(
  'admin_exam_drafts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    examCode: varchar('exam_code', { length: 120 }).notNull().unique(),
    slug: varchar('slug', { length: 140 }).notNull().unique(),
    title: varchar('title', { length: 240 }).notNull(),
    cefrLevel: varchar('cefr_level', { length: 10 }).notNull(),
    providerFormat: varchar('provider_format', { length: 30 }).notNull(),
    workflowStatus: varchar('workflow_status', { length: 30 }).notNull().default('draft'),
    payload: jsonb('payload').notNull(),
    seoPublicQuestionOrders: jsonb('seo_public_question_orders').$type<number[]>().notNull().default([1, 2]),
    aiCheckReport: jsonb('ai_check_report').$type<Record<string, unknown>>().notNull().default({}),
    reviewNotes: text('review_notes'),
    publishedExamId: uuid('published_exam_id').references(() => exams.id, { onDelete: 'set null' }),
    publishedVersionId: uuid('published_version_id').references(() => examVersions.id, { onDelete: 'set null' }),
    createdBy: varchar('created_by', { length: 160 }).notNull(),
    updatedBy: varchar('updated_by', { length: 160 }).notNull(),
    approvedBy: varchar('approved_by', { length: 160 }),
    publishedAt: timestamp('published_at', { withTimezone: true, mode: 'date' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    check('chk_admin_exam_drafts_cefr_level', sql`${table.cefrLevel} IN ('A1', 'A2', 'B1', 'B2')`),
    check('chk_admin_exam_drafts_provider_format', sql`${table.providerFormat} IN ('ÖSD', 'Goethe', 'TELC')`),
    check(
      'chk_admin_exam_drafts_workflow_status',
      sql`${table.workflowStatus} IN ('draft', 'ai_checked', 'teacher_approved', 'published')`
    ),
  ]
);

// 48. gift_codes
export const giftCodes = pgTable(
  'gift_codes',
  {
    code: varchar('code', { length: 50 }).primaryKey(),
    description: varchar('description', { length: 240 }).notNull().default(''),
    daysGranted: integer('days_granted').notNull(),
    maxUses: integer('max_uses').notNull().default(100),
    usedCount: integer('used_count').notNull().default(0),
    expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'date' }),
    isActive: boolean('is_active').notNull().default(true),
    createdBy: varchar('created_by', { length: 160 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    check('chk_gift_codes_uppercase', sql`${table.code} = upper(btrim(${table.code})) AND length(${table.code}) >= 3`),
  ]
);

// 52. learning_lessons (M05 CMS Bai hoc 4 ky nang, Diktat/Shadowing & Lo trinh CEFR)
export const learningLessons = pgTable(
  'learning_lessons',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    slug: varchar('slug', { length: 140 }).notNull().unique(),
    lessonType: varchar('lesson_type', { length: 24 }).notNull(),
    levelCode: varchar('level_code', { length: 16 })
      .notNull()
      .references(() => levels.code, { onUpdate: 'cascade', onDelete: 'restrict' }),
    examStandardCode: varchar('exam_standard_code', { length: 64 }),
    title: varchar('title', { length: 240 }).notNull(),
    summary: text('summary').notNull().default(''),
    status: varchar('status', { length: 24 }).notNull().default('draft'),
    displayOrder: integer('display_order').notNull().default(10),
    audioAssetId: uuid('audio_asset_id').references(() => assets.id, { onDelete: 'restrict' }),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
    createdBy: varchar('created_by', { length: 160 }).notNull(),
    updatedBy: varchar('updated_by', { length: 160 }).notNull(),
    publishedAt: timestamp('published_at', { withTimezone: true, mode: 'date' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    check(
      'chk_learning_lessons_type',
      sql`${table.lessonType} IN ('hoeren', 'lesen', 'schreiben', 'sprechen', 'diktat', 'shadowing')`
    ),
    check(
      'chk_learning_lessons_status',
      sql`${table.status} IN ('draft', 'published', 'archived')`
    ),
    index('idx_learning_lessons_type_level_status_order').on(
      table.lessonType,
      table.levelCode,
      table.status,
      table.displayOrder,
      table.updatedAt
    ),
  ]
);

// 53. marketing_cost_ledger (LI-BIZ-01B: Sổ chi phí chiến dịch & vận hành 3 tầng CPL — INV-34)
export const marketingCostLedger = pgTable(
  'marketing_cost_ledger',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    periodMonth: varchar('period_month', { length: 7 }).notNull(),
    periodStart: date('period_start', { mode: 'string' }).notNull(),
    periodEnd: date('period_end', { mode: 'string' }).notNull(),
    dataOrigin: varchar('data_origin', { length: 24 }).notNull().default('production'),
    costCategory: varchar('cost_category', { length: 32 }).notNull(),
    channelGroup: varchar('channel_group', { length: 32 }).notNull().default('paid_ads'),
    utmCampaign: varchar('utm_campaign', { length: 128 }),
    utmSource: varchar('utm_source', { length: 128 }),
    title: varchar('title', { length: 180 }).notNull(),
    amountVnd: bigint('amount_vnd', { mode: 'number' }).notNull(),
    notes: text('notes'),
    createdBy: varchar('created_by', { length: 160 }).notNull(),
    updatedBy: varchar('updated_by', { length: 160 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    check(
      'chk_mcl_period_month',
      sql`${table.periodMonth} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'`
    ),
    check('chk_mcl_period_dates', sql`${table.periodEnd} >= ${table.periodStart}`),
    check(
      'chk_mcl_data_origin',
      sql`${table.dataOrigin} IN ('production', 'demo', 'test', 'legacy_unclassified')`
    ),
    check(
      'chk_mcl_cost_category',
      sql`${table.costCategory} IN ('media_ads', 'content_seo', 'infra_ops', 'staff_ops', 'other_fixed')`
    ),
    check(
      'chk_mcl_channel_group',
      sql`${table.channelGroup} IN ('organic_seo', 'organic_geo', 'paid_ads', 'social_organic', 'referral', 'direct', 'all_channels')`
    ),
    check('chk_mcl_amount_vnd', sql`${table.amountVnd} >= 0`),
    index('idx_mcl_origin_period_category').on(
      table.dataOrigin,
      table.periodMonth,
      table.costCategory
    ),
    index('idx_mcl_campaign_origin')
      .on(table.utmCampaign, table.dataOrigin)
      .where(sql`${table.utmCampaign} IS NOT NULL`),
  ]
);

// 54. gift_code_redemptions (WP-WEB-01: Lịch sử/trạng thái kích hoạt Gift Code — INV-34)
export const giftCodeRedemptions = pgTable(
  'gift_code_redemptions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    giftCode: varchar('gift_code', { length: 50 })
      .notNull()
      .references(() => giftCodes.code, { onUpdate: 'cascade', onDelete: 'restrict' }),
    visitorId: uuid('visitor_id')
      .notNull()
      .references(() => visitors.id, { onDelete: 'cascade' }),
    learnerId: uuid('learner_id').references(() => learners.id, { onDelete: 'set null' }),
    daysGranted: integer('days_granted').notNull(),
    status: varchar('status', { length: 24 }).notNull().default('active'),
    redeemedAt: timestamp('redeemed_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    check('chk_gcr_days_granted', sql`${table.daysGranted} > 0`),
    check('chk_gcr_status', sql`${table.status} IN ('active', 'expired', 'revoked')`),
    check('chk_gcr_dates', sql`${table.expiresAt} >= ${table.redeemedAt}`),
    index('idx_gcr_visitor_redeemed').on(table.visitorId, table.redeemedAt),
    index('idx_gcr_learner_redeemed')
      .on(table.learnerId, table.redeemedAt)
      .where(sql`${table.learnerId} IS NOT NULL`),
    index('idx_gcr_code_redeemed').on(table.giftCode, table.redeemedAt),
  ]
);
