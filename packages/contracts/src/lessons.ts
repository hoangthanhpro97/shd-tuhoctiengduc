import { z } from 'zod';
import { WritingExamProviderSchema, WritingRequirementSchema, WritingTaskTypeSchema } from './writing.js';
import { SpeakingTaskTypeSchema } from './speaking.js';

export const LearningLessonTypeSchema = z.enum([
  'hoeren',
  'lesen',
  'schreiben',
  'sprechen',
  'diktat',
  'shadowing',
]);
export type LearningLessonType = z.infer<typeof LearningLessonTypeSchema>;

export const LearningLessonStatusSchema = z.enum(['draft', 'published', 'archived']);
export type LearningLessonStatus = z.infer<typeof LearningLessonStatusSchema>;

export const LearningLessonLevelCodeSchema = z.enum(['A1', 'A2', 'B1', 'B2']);
export type LearningLessonLevelCode = z.infer<typeof LearningLessonLevelCodeSchema>;

export const LearningLessonSlugSchema = z
  .string()
  .trim()
  .min(2, 'Slug bài học tối thiểu 2 ký tự.')
  .max(140, 'Slug bài học tối đa 140 ký tự.')
  .regex(/^[a-z0-9-]+$/u, 'Slug chỉ dùng chữ thường, số và dấu gạch ngang.');

export const SkillTranscriptTurnSchema = z
  .object({
    id: z.string().trim().min(1),
    speaker: z.string().trim().min(1),
    textDe: z.string().trim().min(1),
    textVi: z.string().default(''),
    startMs: z.number().nonnegative().optional(),
    endMs: z.number().nonnegative().optional(),
  })
  .superRefine((turn, ctx) => {
    if (
      typeof turn.startMs === 'number' &&
      typeof turn.endMs === 'number' &&
      turn.endMs <= turn.startMs
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endMs'],
        message: 'Mốc endMs phải lớn hơn startMs.',
      });
    }
  });

export const SkillLessonPayloadSchema = z.object({
  provider: z.enum(['Goethe', 'ÖSD', 'TELC']).default('ÖSD'),
  teil: z.string().trim().min(1).default('Teil 1'),
  topic: z.string().trim().max(160).default(''),
  durationMinutes: z.number().int().positive().max(180).default(15),
  description: z.string().trim().max(2000).default(''),
  content: z.string().optional(),
  audioUrl: z.string().trim().optional(),
  transcript: z.array(SkillTranscriptTurnSchema).default([]),
  questions: z
    .array(
      z.object({
        id: z.string().trim().min(1),
        prompt: z.string().trim().min(1),
        options: z
          .array(z.object({ id: z.string().trim().min(1), text: z.string().trim().min(1) }))
          .default([]),
        correctOption: z.string().optional(),
        explanation: z.string().default(''),
        keywords: z.array(z.string()).default([]),
      }),
    )
    .default([]),
  vocabulary: z
    .array(
      z.object({
        id: z.string().trim().min(1),
        term: z.string().trim().min(1),
        article: z.enum(['der', 'die', 'das']).optional(),
        ipa: z.string().default(''),
        partOfSpeech: z.string().default('Nomen'),
        definitionVi: z.string().default(''),
        contextVi: z.string().default(''),
        exampleDe: z.string().default(''),
        exampleVi: z.string().default(''),
      }),
    )
    .default([]),
});
export type SkillLessonPayload = z.infer<typeof SkillLessonPayloadSchema>;

export const SchreibenLessonPayloadSchema = z.object({
  examProvider: WritingExamProviderSchema.default('goethe_b1'),
  part: z.number().int().min(1).max(3).default(1),
  partLabel: z.string().trim().min(1).default('Aufgabe 1'),
  taskType: WritingTaskTypeSchema.default('INFORMAL_EMAIL'),
  topic: z.string().trim().min(1, 'Chủ đề bài viết không được để trống.'),
  durationSeconds: z.number().int().positive().default(1200),
  durationScope: z.enum(['TASK', 'MODULE']).default('TASK'),
  instructionDe: z.string().trim().min(1, 'Yêu cầu đề bài (tiếng Đức) không được để trống.'),
  instructionVi: z.string().default(''),
  bulletPoints: z.array(z.string()).default([]),
  requirements: z.array(WritingRequirementSchema).default([]),
  writingTarget: z
    .object({
      approximateWords: z.number().int().positive().nullable().default(80),
      register: z.enum(['informal', 'formal', 'semi_formal', 'neutral']).default('informal'),
      textTypeLabel: z.string().default('E-Mail'),
    })
    .default({ approximateWords: 80, register: 'informal', textTypeLabel: 'E-Mail' }),
  outline: z
    .array(
      z.object({
        section: z.string().trim().min(1),
        suggestionDe: z.string().trim().min(1),
        tipVi: z.string().optional(),
      }),
    )
    .default([]),
  modelAnswer: z.object({
    textDe: z.string().trim().min(1, 'Bài mẫu tiếng Đức không được để trống.'),
    textVi: z.string().default(''),
    annotations: z
      .array(
        z.object({
          phraseDe: z.string(),
          explanationVi: z.string(),
        }),
      )
      .optional(),
  }),
  redemittel: z
    .array(
      z.object({
        phraseDe: z.string().trim().min(1),
        phraseVi: z.string().trim().min(1),
        category: z.string().default('Redemittel'),
      }),
    )
    .default([]),
  exercise: z
    .object({
      questionVi: z.string().trim().min(1),
      choices: z.array(z.string().trim().min(1)).min(2),
      correctIndex: z.number().int().nonnegative(),
    })
    .optional(),
});
export type SchreibenLessonPayload = z.infer<typeof SchreibenLessonPayloadSchema>;

export const SprechenLessonPayloadSchema = z.object({
  examProvider: z.enum(['goethe_b1', 'osd_zb1', 'osd_zdo_b1', 'goethe_b2', 'osd_zb2']).default('goethe_b1'),
  part: z.number().int().min(1).max(3).default(1),
  taskType: SpeakingTaskTypeSchema.default('PLAN_DIALOG'),
  topic: z.string().trim().min(1, 'Chủ đề bài nói không được để trống.'),
  durationSeconds: z.number().int().positive().default(180),
  instructionDe: z.string().trim().min(1, 'Đề bài tiếng Đức không được để trống.'),
  instructionVi: z.string().default(''),
  bulletPoints: z.array(z.string()).default([]),
  dialogueTurns: z
    .array(
      z.object({
        speaker: z.enum(['A', 'B']),
        textDe: z.string().trim().min(1),
        textVi: z.string().default(''),
        functionLabel: z.string().default(''),
      }),
    )
    .optional(),
  slides: z
    .array(
      z.object({
        folieNumber: z.number().int().positive(),
        titleDe: z.string(),
        titleVi: z.string(),
        contentDe: z.string(),
        contentVi: z.string(),
        pedagogicalTip: z.string(),
      }),
    )
    .optional(),
  feedbackCards: z
    .array(
      z.object({
        category: z.string(),
        phraseDe: z.string(),
        phraseVi: z.string(),
      }),
    )
    .optional(),
  redemittel: z
    .array(
      z.object({
        phraseDe: z.string().trim().min(1),
        phraseVi: z.string().trim().min(1),
        category: z.string().default('Giao tiếp'),
      }),
    )
    .default([]),
  audioUrl: z.string().trim().optional(),
  isSelfStudySample: z.boolean().default(true),
});
export type SprechenLessonPayload = z.infer<typeof SprechenLessonPayloadSchema>;

export const DiktatSentenceSchema = z
  .object({
    id: z.string().trim().min(1),
    textDe: z.string().trim().min(1, 'Câu đáp án tiếng Đức không được để trống.'),
    textVi: z.string().default(''),
    voice: z.enum(['male', 'female']).optional(),
    audioUrlMale: z.string().nullable().optional(),
    audioUrlFemale: z.string().nullable().optional(),
    audioUrl: z.string().default(''),
    wordCount: z.number().int().nonnegative().optional(),
    startSec: z.number().nonnegative('startSec phải >= 0.').nullable().optional(),
    endSec: z.number().nonnegative('endSec phải >= 0.').nullable().optional(),
    vocabulary: z
      .array(
        z.object({
          term: z.string(),
          article: z.enum(['der', 'die', 'das']).optional(),
          ipa: z.string().default(''),
          meaning: z.string().default(''),
        }),
      )
      .default([]),
  })
  .superRefine((item, ctx) => {
    const hasStart = typeof item.startSec === 'number' && Number.isFinite(item.startSec);
    const hasEnd = typeof item.endSec === 'number' && Number.isFinite(item.endSec);
    if (hasEnd && (!hasStart || (item.endSec as number) <= (item.startSec as number))) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endSec'],
        message: 'Mốc thời gian Shadowing không hợp lệ: endSec phải lớn hơn startSec.',
      });
    }
    if (hasStart && !hasEnd) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endSec'],
        message: 'Cần nhập đầy đủ cả mốc startSec và endSec cho câu Shadowing.',
      });
    }
  });

export const DiktatShadowingPayloadSchema = z.object({
  subtitle: z.string().trim().max(500).default(''),
  mode: z.enum(['diktat', 'shadowing']).default('diktat'),
  audioUrl: z.string().trim().optional(),
  items: z.array(DiktatSentenceSchema).min(1, 'Cần ít nhất 1 câu Diktat hoặc Shadowing.'),
});
export type DiktatShadowingPayload = z.infer<typeof DiktatShadowingPayloadSchema>;

export function validateLessonPayloadByType(
  lessonType: LearningLessonType,
  rawPayload: unknown,
): Record<string, unknown> {
  if (lessonType === 'hoeren' || lessonType === 'lesen') {
    return SkillLessonPayloadSchema.parse(rawPayload);
  }
  if (lessonType === 'schreiben') {
    return SchreibenLessonPayloadSchema.parse(rawPayload);
  }
  if (lessonType === 'sprechen') {
    return SprechenLessonPayloadSchema.parse(rawPayload);
  }
  return DiktatShadowingPayloadSchema.parse(rawPayload);
}

export const CreateLearningLessonSchema = z
  .object({
    slug: LearningLessonSlugSchema,
    lessonType: LearningLessonTypeSchema,
    levelCode: LearningLessonLevelCodeSchema,
    examStandardCode: z.string().trim().max(64).nullable().optional(),
    title: z.string().trim().min(3, 'Tiêu đề bài học tối thiểu 3 ký tự.').max(240),
    summary: z.string().trim().max(1000).optional().default(''),
    displayOrder: z.number().int().min(0).max(99999).optional().default(10),
    audioAssetId: z.string().uuid().nullable().optional(),
    payload: z.record(z.string(), z.unknown()),
  })
  .strict()
  .superRefine((data, ctx) => {
    try {
      validateLessonPayloadByType(data.lessonType, data.payload);
    } catch (err) {
      if (err instanceof z.ZodError) {
        for (const issue of err.issues) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['payload', ...issue.path],
            message: issue.message,
          });
        }
      }
    }
  });

export const UpdateLearningLessonSchema = z
  .object({
    slug: LearningLessonSlugSchema.optional(),
    levelCode: LearningLessonLevelCodeSchema.optional(),
    examStandardCode: z.string().trim().max(64).nullable().optional(),
    title: z.string().trim().min(3, 'Tiêu đề bài học tối thiểu 3 ký tự.').max(240).optional(),
    summary: z.string().trim().max(1000).optional(),
    displayOrder: z.number().int().min(0).max(99999).optional(),
    audioAssetId: z.string().uuid().nullable().optional(),
    payload: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

export const ReorderLearningLessonsSchema = z
  .object({
    items: z
      .array(
        z.object({
          id: z.string().uuid('ID bài học không hợp lệ.'),
          displayOrder: z.number().int().min(0).max(99999),
        }),
      )
      .min(1, 'Danh sách sắp xếp tối thiểu 1 bài học.')
      .max(200),
  })
  .strict();
